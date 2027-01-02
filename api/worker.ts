// The engine, in a process of its own: file → ffmpeg → mono 16 kHz in pieces → words. The whole audio is never in memory as PCM.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { Worker as Thread } from "node:worker_threads";
import { decodeArgs, SAYS } from "../shared/contract.ts";
import type { Paragraph } from "../shared/transcript.ts";
import { engineOf } from "../src/engine/engines.ts";
import { modelOf } from "../src/engine/models.ts";
import { RATE } from "../src/engine/resample.ts";
import type { Engine } from "../src/engine/speech.ts";
import { transcriber } from "../src/engine/transcriber.ts";

export interface Job { path: string; lang: string }
export type Failure = "bad-audio" | "no-ffmpeg" | "engine";
export type News = { type: "progress"; seconds: number } | { type: "done"; duration: number; lang: string | null; paragraphs: Paragraph[] } | { type: "error"; code: Failure; detail: string };
const send = (n: News) => { if (process.connected) process.send!(n, () => {}); }; // nobody to tell, if whoever asked has gone
class Problem extends Error {
  code: Failure;
  constructor(code: Failure, detail: string) { super(detail); this.code = code; }
}

// Engines start their threads as a web page does
globalThis.Worker = class {
  onmessage?: (e: { data: unknown }) => void;
  onerror?: (e: Error) => void;
  private thread: Thread;
  constructor(url: URL) {
    this.thread = new Thread(new URL("./helper.ts", import.meta.url), { workerData: url.href });
    this.thread.on("message", (data) => this.onmessage?.({ data }));
    this.thread.on("error", (e) => this.onerror?.(e as Error));
  }
  postMessage(m: unknown) { this.thread.postMessage(m); }
  terminate() { void this.thread.terminate(); }
} as unknown as typeof Worker;

const model = modelOf(null);
async function open(threads: number): Promise<Engine> {
  const dir = new URL(`../public/asr/${model.manifest.version}/`, import.meta.url);
  const files = new Map(await Promise.all(model.needs(threads).map(async (n) => [n, new Uint8Array(await readFile(new URL(n, dir)))] as const)));
  return (await engineOf(model))(files, threads, model);
}
const threads = Math.min(4, availableParallelism());
const engine = open(threads).catch((e) => {
  if (threads === 1) throw e;
  console.error("one thread:", e);
  return open(1);
});
engine.catch(() => {}); // told with the job

async function* decode(path: string) {
  const p = spawn("ffmpeg", decodeArgs(path), { stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  p.stderr.setEncoding("utf8").on("data", (s: string) => { said = (said + s).slice(-500); });
  const end = new Promise<number | null>((ok, fail) => {
    p.on("error", (e: NodeJS.ErrnoException) => fail(e.code === "ENOENT" ? new Problem("no-ffmpeg", SAYS.noFfmpeg) : e));
    p.on("close", ok);
  });
  end.catch(() => {});
  let piece = new Uint8Array(RATE * 4), at = 0;
  try {
    // Always pieces of a second, as in Kotlin: in a pause, the engine starts the next sentence where the piece ends. With those of the pipe,
    // the same file gave another text each time
    for await (const c of p.stdout as AsyncIterable<Buffer>) {
      for (let i = 0; i < c.length;) {
        const n = Math.min(c.length - i, piece.length - at);
        piece.set(c.subarray(i, i + n), at);
        i += n; at += n;
        if (at === piece.length) { yield new Float32Array(piece.buffer); piece = new Uint8Array(RATE * 4); at = 0; }
      }
    }
    if (at >= 4) yield new Float32Array(piece.slice(0, at & ~3).buffer);
    const code = await end;
    // Without a code, something killed it: what there is would be a cut text
    if (code === null) throw new Problem("engine", "ffmpeg was stopped before the end");
    if (code) throw new Problem("bad-audio", said.includes("matches no streams") ? SAYS.noSound : said.trim().replaceAll(path, "the file") || SAYS.unreadable);
  } finally { p.kill(); }
}

async function run({ path, lang }: Job) {
  let heard: string | null = lang === "auto" ? null : lang, samples = 0, told = 0;
  const t = transcriber(await engine, { lang, langs: model.langs, onLang: (l, sure) => { heard = sure ? l : null; } });
  for await (const pcm of decode(path)) {
    await t.push(pcm);
    samples += pcm.length;
    if (samples - told >= 10 * RATE) { told = samples; send({ type: "progress", seconds: samples / RATE }); }
  }
  if (!samples) throw new Problem("bad-audio", SAYS.noSound);
  const paragraphs = await t.finish();
  send({ type: "done", duration: samples / RATE, lang: heard, paragraphs });
}
process.on("disconnect", () => process.exit());
process.on("message", (job: Job) => {
  run(job).catch((e) => send({ type: "error", code: e instanceof Problem ? e.code : "engine", detail: String(e?.message ?? e) }));
});
