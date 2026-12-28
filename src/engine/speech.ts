// What a speech model is for the rest of the app. How to add one: docs/speech-engines.md
import type { RawWord } from "../../shared/transcript.ts";

/** `from`: its address, from `source`. */
export interface ModelFile { from: string; bytes: number; sha256: string }
/** A JSON file. `version` names the folder and the cache of the files: change it when any of them changes, and never repeat it. */
export interface Manifest { version: string; source: string; files: Record<string, ModelFile> }
export type Credit = readonly [name: string, url: string, licence: string];

/** The light part, for the screens: nothing here loads the engine. */
export interface SpeechModel {
  /** The choice of the user is kept with it. */
  id: string;
  /** Which code runs it, in engines.ts. Several models can share one. */
  engine: string;
  name: string;
  homepage: string;
  licence: string;
  /** What it is made with, for the About page. */
  credits?: readonly Credit[];
  /** Language codes (BCP 47). The first one is used when there is nothing to choose by. */
  langs: readonly string[];
  /** It can tell which of them is spoken: the engine has `detect`. */
  detects: boolean;
  /** It can write while someone speaks: the engine has `listen`. */
  live: boolean;
  manifest: Manifest;
  /** The files for this many threads. The ones for a single thread are kept too, in case threads fail one day. */
  needs(threads: number): string[];
}

/** The heavy part. It runs in a worker of its own, which is ended to give the memory back. */
export interface Engine {
  /** The language of some audio, one of the model's. Null when there is no speech. */
  detect?(pcm: Float32Array): Later<{ lang: string; confidence: number } | null>;
  /** A whole audio, from start to end. `tuning`: numbers of its own, only for scripts/bench.mjs. */
  transcribe(lang: string, tuning?: Record<string, number>): Transcription;
  /** Live audio. */
  listen?(lang: string): Session;
}
/** Audio comes in pieces of any size, mono at 16 kHz. The next one waits for the promise of the last. Times are in seconds from the start. */
export interface Transcription {
  push(pcm: Float32Array): Later<RawWord[]>;
  finish(): Later<RawWord[]>;
}
export interface Session {
  /** `words` are final. `open`: the whole sentence being said, as it stands now; without it, it has not changed. */
  push(pcm: Float32Array): Later<{ words: RawWord[]; open?: RawWord[] }>;
  free(): void;
}
export type Files = ReadonlyMap<string, Uint8Array<ArrayBuffer>>;
/** `files`: the ones of `needs(threads)`, already checked. If it fails with several threads, it is asked again with one. */
export type StartEngine = (files: Files, threads: number, model: SpeechModel) => Promise<Engine>;
export type Later<T> = T | Promise<T>;
