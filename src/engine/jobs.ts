// The queue of transcriptions: one at a time, each in its own worker. Ending the worker gives all its memory back.
import type { Paragraph } from "../../shared/transcript.ts";
import { keepAwake } from "../lib/awake.ts";
import { createAtom } from "@tanstack/react-store";
import { demoSpent, maxSeconds, takeDemo } from "../lib/demo.ts";
import { edit, kv, localAudio, notes, setAudio } from "../lib/store.ts";
import { messages } from "../i18n/index.ts";
import { transcribed } from "../lib/thanks.ts";
import { toast } from "../lib/toast.ts";
import { isDownloaded } from "./assets.ts";
import { askToKeep, modelChanged, modelMB, rememberLang, speechModel, usualLang } from "./model.ts";
import type { EngineErrorCode, EngineEvent, Job } from "./protocol.ts";
import type { SpeechModel } from "./speech.ts";
import { threads } from "./threads.ts";

export interface JobState {
  phase: "queued" | "starting" | "download" | "work" | "error";
  /** False when it only compresses the audio. */
  asr: boolean;
  done: number;
  /** What there is to download, if it is not here. */
  mb: number;
  lang: string | null;
  paragraphs: Paragraph[];
  error: EngineErrorCode | "storage" | "network" | null;
}
export const jobs = createAtom<ReadonlyMap<string, JobState>>(new Map());
const START: JobState = { phase: "queued", asr: true, done: 0, mb: 0, lang: null, paragraphs: [], error: null };

/** The text written while recording. It stays on screen until the good one covers it. */
const drafts = new Map<string, Paragraph[]>();
const over = (done: Paragraph[], draft: Paragraph[]) => {
  const at = done.at(-1)?.at(-1)?.[2] ?? 0;
  return [...done, ...draft.map((p) => p.filter((w) => w[1] >= at)).filter((p) => p.length)];
};

/** With the model that was chosen when it was asked for. Without a language, it is only compressed. */
interface Asked { id: string; lang: string | null; model: SpeechModel }
const queue: Asked[] = [];
interface Running { id: string; worker: Worker | null; end: () => void }
let current: Running | null = null;

function update(id: string, change: Partial<JobState> | null) {
  const m = new Map(jobs.get());
  if (change) m.set(id, { ...START, ...m.get(id), ...change }); else m.delete(id);
  jobs.set(m);
}

/** After recording or opening a file: compresses it, and transcribes it if the model is already here. */
export async function processNew(id: string, draft?: Paragraph[]) {
  if (draft?.length) drafts.set(id, draft);
  const model = speechModel.get();
  enqueue(id, !demoSpent() && (await isDownloaded(model, threads())) ? usualLang(model) : null, model);
}
/** Where the model cannot tell the language, the one people choose is the one for the next notes. */
export function transcribe(id: string, lang: string) {
  if (!speechModel.get().detects) rememberLang(lang);
  enqueue(id, lang);
}

function enqueue(id: string, lang: string | null, model = speechModel.get()) {
  const at = queue.findIndex((q) => q.id === id);
  if (at >= 0) queue.splice(at, 1);
  queue.push({ id, lang, model });
  if (current?.id !== id) update(id, { ...START, asr: lang !== null, paragraphs: (lang && drafts.get(id)) || [] });
  void next();
}
export function cancel(id: string) {
  const at = queue.findIndex((q) => q.id === id);
  if (at >= 0) queue.splice(at, 1);
  if (current?.id === id) current.end();
  update(id, null);
}

/** Stops writing the text, but its audio is still got ready to be saved. */
export function cancelText(id: string) {
  cancel(id);
  if (notes.get(id)?.local?.ready === false) enqueue(id, null);
}

/**
 * Notes whose audio was being prepared when the app was closed. Only that: writing the text is asked for again. If it has failed
 * twice, the audio goes to the account as it is.
 */
export async function goOn() {
  const live = new Set((await navigator.locks?.query())?.held?.map((l) => l.name)), before = (await kv.get<Record<string, number>>("tries")) ?? {}, tries: Record<string, number> = {};
  const left = notes.toArray.filter((n) => !n.deleted && n.local && !n.local.ready && !live.has(`job:${n.id}`) && !jobs.get().has(n.id));
  for (const n of left) tries[n.id] = (before[n.id] ?? 0) + 1;
  await kv.set("tries", tries);
  for (const n of left) if (tries[n.id] > 2) await edit(n.id, { local: { ...n.local!, ready: true } }); else enqueue(n.id, null);
}

async function next() {
  if (current || !queue.length) return;
  const asked = queue.shift()!;
  const awake = keepAwake(), work = async () => { if (!gone) await new Promise<void>((end) => { current = { id: asked.id, worker: null, end }; void start(asked, end); }); };
  let gone = false;
  // The lock tells the other tabs that it is being done
  current = { id: asked.id, worker: null, end: () => { gone = true; } };
  await (navigator.locks ? navigator.locks.request(`job:${asked.id}`, { mode: "shared" }, work) : work());
  (current as Running | null)?.worker?.terminate();
  current = null;
  awake();
  void next();
}

async function start({ id, lang, model }: Asked, end: () => void) {
  const fail = (error: JobState["error"]) => { update(id, { phase: "error", error }); end(); };
  const mine = () => current?.id === id && current.end === end;
  const note = notes.get(id);
  if (!note) return end();
  const draft = (lang && drafts.get(id)) || [];
  drafts.delete(id);
  update(id, { ...START, asr: lang !== null, phase: "starting", mb: modelMB(model), paragraphs: draft });
  let source = await localAudio(id);
  if (!source && note.remote) {
    try { source = await fetch(`/api/audio/${note.remote.id}`).then((r) => (r.ok ? r.blob() : undefined)); } catch { /* below */ }
    if (!source) return fail("network");
  }
  if (!mine()) return;
  if (!source) { update(id, null); return end(); }

  const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
  current!.worker = worker;
  worker.onerror = (e) => { console.error(e.message); fail("engine"); };
  let paragraphs: Paragraph[] = [], heard: string | null = lang === "auto" ? null : lang, spoken = lang !== null, asked = false;
  let allowed: Promise<boolean> = Promise.resolve(true);
  worker.onmessage = async ({ data: e }: MessageEvent<EngineEvent>) => {
    if (!mine()) return;
    switch (e.type) {
      case "download": if (!asked) { asked = true; askToKeep(); } return update(id, { phase: "download", done: e.done / e.total });
      case "ready":
        update(id, { phase: "work", done: 0 });
        if (asked) void modelChanged();
        if (!e.kept) toast(messages().modelNotKept, undefined, 15_000);
        // Counted once the model is here: a failed download does not use up the demo
        allowed = takeDemo();
        // None left: the audio is kept, without its text
        if (!(await allowed) && mine()) { enqueue(id, null); end(); }
        return;
      case "too-long": spoken = false; return update(id, { asr: false });
      case "lang": heard = e.lang; return update(id, { lang: e.lang });
      case "progress": return update(id, { phase: "work", done: e.done });
      case "words": paragraphs = [...paragraphs.slice(0, e.from), ...e.paragraphs]; return update(id, { paragraphs: over(paragraphs, draft) });
      case "error": console.error("engine:", e.detail); return fail(e.code);
      case "done": {
        if (!(await allowed) || !mine()) return;
        const n = notes.get(id);
        if (!n) return end();
        try {
          if (e.audio && !n.local?.ready) await setAudio(id, e.audio);
          const local = n.local && !n.local.ready ? { ...n.local, ready: true } : n.local;
          const result = { duration: e.duration, peaks: e.peaks, local };
          if (!spoken) await edit(id, result);
          else { await edit(id, { ...result, paragraphs, lang: heard }); if (paragraphs.length) transcribed(); }
          update(id, null);
        } catch (err) { console.error(err); return fail("storage"); }
        end();
      }
    }
  };
  worker.postMessage({ type: "start", source, encode: !!note.local && !note.local.ready, asr: lang === null ? null : { model: model.id, lang, threads: threads(), maxSeconds: maxSeconds() } } satisfies Job);
}
