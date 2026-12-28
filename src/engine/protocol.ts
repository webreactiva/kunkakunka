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

export type EngineErrorCode = "format" | "no-audio" | "download" | "corrupt-model" | "engine";

export type EngineEvent =
  | { type: "download"; done: number; total: number }
  | { type: "ready"; threads: number; loadMs: number }
  | { type: "lang"; lang: SpeechLang; confidence: number }
  | { type: "progress"; done: number }
  | { type: "too-long" }
  | { type: "words"; paragraphs: Paragraph[]; from: number }
  | { type: "done"; duration: number; peaks: number[]; audio: Blob | null; ms: number }
  | { type: "error"; code: EngineErrorCode; detail: string };
