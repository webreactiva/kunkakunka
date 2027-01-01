// Audio in pieces of any size → paragraphs, for the worker of the app and for the one of api/. Nothing here needs a browser.
import { appendRaw, trimEmpty, type Paragraph, type RawWord } from "../../shared/transcript.ts";
import { concat, RATE } from "./resample.ts";
import type { Engine, Transcription } from "./speech.ts";

/** What is heard to know the language. */
const HEAD = 60;
export interface TranscriberOptions {
  /** One of `langs`, or "auto". */
  lang: string;
  langs: readonly string[];
  tuning?: Record<string, number>;
  onLang?(lang: string, confidence: number): void;
  /** `paragraphs` take the place of the ones from `from` on. */
  onWords?(from: number, paragraphs: Paragraph[]): void;
}

export function transcriber(engine: Engine, o: TranscriberOptions) {
  let file: Transcription | null = null, paragraphs: Paragraph[] = [];
  let head: Float32Array[] = [], held = 0, wait: Float32Array[] = [], waiting = 0;

  const words = (raw: RawWord[]) => {
    if (!raw.length) return;
    const from = Math.max(0, paragraphs.length - 1);
    paragraphs = appendRaw(paragraphs, raw);
    o.onWords?.(from, trimEmpty(paragraphs.slice(from)));
  };
  if (o.lang !== "auto") file = engine.transcribe(o.lang, o.tuning);
  const guess = async () => {
    const r = await engine.detect?.(concat(head, held)), lang = r?.lang ?? o.langs[0];
    o.onLang?.(lang, r?.confidence ?? 0);
    file = engine.transcribe(lang, o.tuning);
    for (const c of head) words(await file.push(c));
    head = [];
  };

  // Half a second at a time: decoders give tiny pieces, and each call into the engine has a cost
  const flush = async () => {
    if (!waiting) return;
    const c = concat(wait, waiting);
    wait = []; waiting = 0;
    if (file) return words(await file.push(c));
    head.push(c); held += c.length;
    if (held >= HEAD * RATE) await guess();
  };
  return {
    async push(pcm: Float32Array) { wait.push(pcm); waiting += pcm.length; if (waiting >= RATE / 2) await flush(); },
    async finish() { await flush(); if (!file) await guess(); words(await file!.finish()); return trimEmpty(paragraphs); },
  };
}
