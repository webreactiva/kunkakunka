// The engine, in a process of its own: file → ffmpeg → mono 16 kHz in pieces → words. The whole audio is never in memory as PCM.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { Worker as Thread } from "node:worker_threads";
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

// Sound in one file. Without playlists and the like, which can name other files and addresses
const FORMATS = "aac,ac3,aiff,amr,asf,au,avi,caf,flac,flv,matroska,mov,mp3,mpeg,mpegts,ogg,w64,wav,webm";
const SILENT = "there is no sound in it";
async function* decode(path: string) {
  const p = spawn("ffmpeg", ["-v", "error", "-nostdin", "-protocol_whitelist", "file", "-format_whitelist", FORMATS, "-i", `file:${path}`, "-map", "0:a:0",
    // Silence where the file has none: the times are those of the video, also when its sound starts later
    "-af", "aresample=async=1:first_pts=0", "-f", "f32le", "-ac", "1", "-ar", String(RATE), "pipe:1"], { stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  p.stderr.setEncoding("utf8").on("data", (s: string) => { said = (said + s).slice(-500); });
  const end = new Promise<number | null>((ok, fail) => {
    p.on("error", (e: NodeJS.ErrnoException) => fail(e.code === "ENOENT" ? new Problem("no-ffmpeg", "ffmpeg is not installed, or not in the PATH") : e));
    p.on("close", ok);
  });
  end.catch(() => {});
  let rest: Buffer = Buffer.alloc(0);
  try {
    for await (const c of p.stdout) {
      const b = rest.length ? Buffer.concat([rest, c]) : (c as Buffer), whole = b.length & ~3;
      rest = b.subarray(whole);
      // A copy: samples have to start at a multiple of 4
      if (whole) yield new Float32Array(new Uint8Array(b.subarray(0, whole)).buffer);
    }
    const code = await end;
    // Without a code, something killed it: what there is would be a cut text
    if (code === null) throw new Problem("engine", "ffmpeg was stopped before the end");
    if (code) throw new Problem("bad-audio", said.includes("matches no streams") ? SILENT : said.trim().replaceAll(path, "the file") || "ffmpeg could not read it");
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
  if (!samples) throw new Problem("bad-audio", SILENT);
  const paragraphs = await t.finish();
  send({ type: "done", duration: samples / RATE, lang: heard, paragraphs });
}
process.on("disconnect", () => process.exit());
process.on("message", (job: Job) => {
  run(job).catch((e) => send({ type: "error", code: e instanceof Problem ? e.code : "engine", detail: String(e?.message ?? e) }));
});
