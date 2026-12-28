// The text that appears while recording. If this device cannot keep up, it stops and the recording goes on.
import { createAtom } from "@tanstack/react-store";
import type { Paragraph } from "../../shared/transcript.ts";
import { demoSpent } from "../lib/demo.ts";
import { isDownloaded } from "./assets.ts";
import { likelyLang, rememberLang, speechModel } from "./model.ts";
import type { LiveEvent, LiveJob } from "./protocol.ts";
import { threads } from "./threads.ts";

export interface LiveState { phase: "off" | "starting" | "on" | "slow"; paragraphs: Paragraph[]; open: string }
const OFF: LiveState = { phase: "off", paragraphs: [], open: "" };
export const live = createAtom<LiveState>(OFF);

const WANTED = "live", LATE = 15;
export const liveWanted = createAtom(typeof window === "undefined" || localStorage.getItem(WANTED) !== "no");
export function wantLive(on: boolean) { localStorage.setItem(WANTED, on ? "yes" : "no"); liveWanted.set(on); }

let worker: Worker | null = null;
const stop = () => { worker?.terminate(); worker = null; };

/** What the recorder needs to send the sound here. Null if there is no model, it cannot do it, or nobody wants it. */
export async function startLive(): Promise<((pcm: Float32Array<ArrayBuffer>, rate: number) => void) | null> {
  const model = speechModel.get();
  stop();
  live.set(OFF);
  if (!model.live || !liveWanted.get() || demoSpent() || !(await isDownloaded(model, threads()).catch(() => false))) return null;
  live.set({ ...OFF, phase: "starting" });
  const w = (worker = new Worker(new URL("./live.worker.ts", import.meta.url), { type: "module" }));
  const post = (j: LiveJob, t: Transferable[] = []) => w.postMessage(j, t);
  let sent = 0, heard = 0, asked = false;
  const quit = (why: unknown) => { if (worker !== w) return; console.warn("live text:", why); stop(); live.set({ ...live.get(), phase: "slow" }); };
  w.onerror = (e) => quit(e.message);
  w.onmessage = ({ data: e }: MessageEvent<LiveEvent>) => {
    if (worker !== w) return;
    if (e.type === "error") return quit(e.detail);
    if (e.type === "ready") return live.set({ ...live.get(), phase: "on" });
    heard = e.heard;
    rememberLang(e.lang);
    live.set({ phase: "on", paragraphs: e.paragraphs, open: e.open });
  };
  return (pcm, rate) => {
    if (worker !== w) return;
    if (!asked) { asked = true; post({ type: "start", model: model.id, rate, threads: threads(), lang: likelyLang(model) }); }
    sent += pcm.length / rate;
    if (sent - heard > LATE) return quit("too slow");
    post({ type: "pcm", pcm }, [pcm.buffer]);
  };
}

/** Ends it and gives what was written, as a draft for the note. */
export function endLive(): Paragraph[] {
  const { paragraphs, open } = live.get(), at = paragraphs.at(-1)?.at(-1)?.[2] ?? 0;
  stop();
  live.set(OFF);
  return open ? [...paragraphs, open.split(" ").map((w) => [w, at, at] as [string, number, number])] : paragraphs;
}
