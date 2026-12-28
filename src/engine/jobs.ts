// The queue of transcriptions: one at a time, each in its own worker. Ending the worker gives all its memory back.
import type { Paragraph } from "../../shared/transcript.ts";
import { keepAwake } from "../lib/awake.ts";
import { createAtom } from "@tanstack/react-store";
import { demoSpent, maxSeconds, takeDemo } from "../lib/demo.ts";
import { edit, localAudio, notes, setAudio } from "../lib/store.ts";
import { canThread, isDownloaded } from "./assets.ts";
import type { EngineErrorCode, EngineEvent, Job, SpeechLang } from "./protocol.ts";

export const BEAM = 4;
export const threads = () => (canThread() ? Math.min(4, navigator.hardwareConcurrency || 1) : 1);

export interface JobState {
  phase: "queued" | "starting" | "download" | "work" | "error";
  /** False when it only compresses the audio. */
  asr: boolean;
  done: number;
  lang: SpeechLang | null;
  paragraphs: Paragraph[];
  error: EngineErrorCode | "storage" | "network" | null;
}
export const jobs = createAtom<ReadonlyMap<string, JobState>>(new Map());
const START: JobState = { phase: "queued", asr: true, done: 0, lang: null, paragraphs: [], error: null };

const queue: { id: string; lang: SpeechLang | "auto" | null }[] = [];
interface Running { id: string; worker: Worker | null; end: () => void }
let current: Running | null = null;

function update(id: string, change: Partial<JobState> | null) {
  const m = new Map(jobs.get());
  if (change) m.set(id, { ...START, ...m.get(id), ...change }); else m.delete(id);
  jobs.set(m);
}

/** After recording or opening a file: compresses it, and transcribes it if the model is already here. */
export async function processNew(id: string) { enqueue(id, !demoSpent() && (await isDownloaded(threads())) ? "auto" : null); }
export const transcribe = (id: string, lang: SpeechLang | "auto") => enqueue(id, lang);

function enqueue(id: string, lang: SpeechLang | "auto" | null) {
  const at = queue.findIndex((q) => q.id === id);
  if (at >= 0) queue.splice(at, 1);
  queue.push({ id, lang });
  if (current?.id !== id) update(id, { ...START, asr: lang !== null });
  void next();
}
export function cancel(id: string) {
  const at = queue.findIndex((q) => q.id === id);
  if (at >= 0) queue.splice(at, 1);
  if (current?.id === id) current.end();
  update(id, null);
}

async function next() {
  if (current || !queue.length) return;
  const { id, lang } = queue.shift()!;
  const awake = keepAwake();
  await new Promise<void>((end) => { current = { id, worker: null, end }; void start(id, lang, end); });
  (current as Running | null)?.worker?.terminate();
  current = null;
  awake();
  void next();
}

async function start(id: string, lang: SpeechLang | "auto" | null, end: () => void) {
  const fail = (error: JobState["error"]) => { update(id, { phase: "error", error }); end(); };
  const mine = () => current?.id === id && current.end === end;
  const note = notes.get(id);
  if (!note) return end();
  update(id, { ...START, asr: lang !== null, phase: "starting" });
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
  let paragraphs: Paragraph[] = [], heard: SpeechLang | null = lang === "auto" ? null : lang, spoken = lang !== null;
  let allowed: Promise<boolean> = Promise.resolve(true);
  worker.onmessage = async ({ data: e }: MessageEvent<EngineEvent>) => {
    if (!mine()) return;
    switch (e.type) {
      case "download": return update(id, { phase: "download", done: e.done / e.total });
      case "ready":
        update(id, { phase: "work", done: 0 });
        // Counted once the model is here: a failed download does not use up the demo
        allowed = takeDemo();
        // None left: the audio is kept, without its text
        if (!(await allowed) && mine()) { enqueue(id, null); end(); }
        return;
      case "too-long": spoken = false; return update(id, { asr: false });
      case "lang": heard = e.lang; return update(id, { lang: e.lang });
      case "progress": return update(id, { phase: "work", done: e.done });
      case "words": paragraphs = [...paragraphs.slice(0, e.from), ...e.paragraphs]; return update(id, { paragraphs });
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
          else await edit(id, { ...result, paragraphs, lang: heard });
          update(id, null);
        } catch (err) { console.error(err); return fail("storage"); }
        end();
      }
    }
  };
  worker.postMessage({ type: "start", source, encode: !!note.local && !note.local.ready, asr: lang && { lang, threads: threads(), beam: BEAM, maxSeconds: maxSeconds() } } satisfies Job);
}
