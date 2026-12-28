import type { Paragraph } from "../../shared/transcript.ts";

/** Languages of the bundled model. "auto" lets tinylid choose among them. */
export const SPEECH_LANGS = ["en", "es", "it", "pt"] as const;
export type SpeechLang = (typeof SPEECH_LANGS)[number];

export interface Job {
  type: "start";
  source: Blob;
  /** Transcribe. Without it the worker only compresses. */
  asr: { lang: SpeechLang | "auto"; threads: number; beam: number; /** Longer audio is kept but not transcribed. 0: no limit. */ maxSeconds: number } | null;
  /** Make the compressed copy that is kept and synced. */
  encode: boolean;
}

export interface FetchJob { type: "fetch"; threads: number }

export type EngineErrorCode = "format" | "no-audio" | "download" | "corrupt-model" | "engine";

export type EngineEvent =
  | { type: "download"; done: number; total: number }
  | { type: "ready"; threads: number; loadMs: number; /** The model stays on this device. */ kept: boolean }
  | { type: "fetched"; kept: boolean }
  | { type: "lang"; lang: SpeechLang; confidence: number }
  | { type: "progress"; done: number }
  | { type: "too-long" }
  | { type: "words"; paragraphs: Paragraph[]; from: number }
  | { type: "done"; duration: number; peaks: number[]; audio: Blob | null; ms: number }
  | { type: "error"; code: EngineErrorCode; detail: string };

/** The text while someone speaks. `rate`: of the samples. `lang`: where to start; it changes if another one is heard. */
export type LiveJob = { type: "start"; rate: number; threads: number; lang: SpeechLang } | { type: "pcm"; pcm: Float32Array<ArrayBuffer> };
export type LiveEvent =
  | { type: "ready" }
  /** `open`: the sentence that is still being said; it can change. `heard`: seconds of audio so far. */
  | { type: "text"; paragraphs: Paragraph[]; open: string; heard: number; lang: SpeechLang }
  | { type: "error"; detail: string };
