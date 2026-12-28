import type { Paragraph } from "../../shared/transcript.ts";

export interface Job {
  type: "start";
  source: Blob;
  /** Transcribe. Without it the worker only compresses. */
  asr: {
    /** Its id. */
    model: string;
    /** "auto": the model tells which one it is. */
    lang: string;
    threads: number;
    /** Longer audio is kept but not transcribed. 0: no limit. */
    maxSeconds: number;
    /** Numbers for the engine, only to measure. */
    tuning?: Record<string, number>;
  } | null;
  /** Make the compressed copy that is kept and synced. */
  encode: boolean;
}

export interface FetchJob { type: "fetch"; model: string; threads: number }

export type EngineErrorCode = "format" | "no-audio" | "download" | "corrupt-model" | "engine";

export type EngineEvent =
  | { type: "download"; done: number; total: number }
  | { type: "ready"; threads: number; loadMs: number; /** The model stays on this device. */ kept: boolean }
  | { type: "fetched"; kept: boolean }
  | { type: "lang"; lang: string; confidence: number }
  | { type: "progress"; done: number }
  | { type: "too-long" }
  | { type: "words"; paragraphs: Paragraph[]; from: number }
  | { type: "done"; duration: number; peaks: number[]; audio: Blob | null; ms: number }
  | { type: "error"; code: EngineErrorCode; detail: string };

/** The text while someone speaks. `rate`: of the samples. `lang`: where to start; it changes if the model hears another one. */
export type LiveJob = { type: "start"; model: string; rate: number; threads: number; lang: string } | { type: "pcm"; pcm: Float32Array<ArrayBuffer> };
export type LiveEvent =
  | { type: "ready" }
  /** `open`: the sentence that is still being said; it can change. `heard`: seconds of audio so far. */
  | { type: "text"; paragraphs: Paragraph[]; open: string; heard: number; lang: string }
  | { type: "error"; detail: string };
