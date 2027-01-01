// The queue: one audio at a time, in a process that is ended when there has been no work for a while. A thread would be
// simpler, but it did not give the memory back.
import { fork, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import type { Paragraph } from "../shared/transcript.ts";
import { modelOf } from "../src/engine/models.ts";
import type { Failure, Job, News } from "./worker.ts";

const IDLE = 60_000;
export const LANGS = modelOf(null).langs;
export interface Result { /** Seconds. */ duration: number; /** Null when it was not clear. */ lang: string | null; paragraphs: Paragraph[] }
export interface Options { /** One of LANGS. Without it, it is detected. */ lang?: string; signal?: AbortSignal; onProgress?(seconds: number): void }
export class TranscribeError extends Error {
  code: Failure;
  constructor(code: Failure, detail: string) { super(detail); this.code = code; }
}

/** What is missing to be able to work, said for a person. */
export function missing(): string | null {
  const m = modelOf(null), dir = new URL(`../public/asr/${m.manifest.version}/`, import.meta.url);
  if (!m.needs(1).every((n) => existsSync(new URL(n, dir)))) return "The speech model is not here. Run `pnpm assets` in the folder of kunkakunka.";
  if (spawnSync("ffmpeg", ["-version"]).error) return "ffmpeg is not installed, or not in the PATH. It is what reads the audio files.";
  return null;
}

let worker: ChildProcess | null = null, idle: NodeJS.Timeout | undefined, last: Promise<unknown> = Promise.resolve();
const stop = () => { worker?.kill("SIGKILL"); worker = null; };
process.on("exit", stop);

function start() {
  // Its standard output goes nowhere: in the MCP server, that is where the protocol goes
  const w = fork(new URL("./worker.ts", import.meta.url), { execArgv: [], stdio: ["ignore", "ignore", "inherit", "ipc"] });
  // It can also end while there is no work
  w.on("error", () => {}).on("exit", () => { if (worker === w) worker = null; });
  return w;
}

/** `path`: an audio or video file of this computer. */
export function transcribe(path: string, o: Options = {}): Promise<Result> {
  const turn = last.then(() => { o.signal?.throwIfAborted(); return run({ path, lang: o.lang ?? "auto" }, o); });
  last = turn.catch(() => {});
  // Whoever leaves does not wait for their turn
  return new Promise((ok, fail) => { o.signal?.addEventListener("abort", () => fail(o.signal!.reason), { once: true }); turn.then(ok, fail); });
}

function run(job: Job, { signal, onProgress }: Options) {
  clearTimeout(idle);
  const w = (worker ??= start());
  let done = () => {};
  return new Promise<Result>((ok, fail) => {
    const broken = (e: unknown) => { stop(); fail(e); };
    const crash = (e: unknown) => broken(new TranscribeError("engine", `the process of the engine ended: ${e}`));
    const aborted = () => broken(signal!.reason);
    const news = (n: News) => {
      if (n.type === "progress") onProgress?.(n.seconds);
      else if (n.type === "done") ok(n);
      // After a failure of the engine, the next one starts from zero
      else (n.code === "engine" ? broken : fail)(new TranscribeError(n.code, n.detail));
    };
    w.on("message", news).on("error", crash).on("exit", crash);
    signal?.addEventListener("abort", aborted);
    done = () => { w.off("message", news).off("error", crash).off("exit", crash); signal?.removeEventListener("abort", aborted); };
    w.send(job);
  }).finally(() => {
    done();
    idle = setTimeout(stop, IDLE);
  });
}
