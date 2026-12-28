// tinyasr behind the interface of speech.ts.
import type { RawWord } from "../../../shared/transcript.ts";
import type { Engine, StartEngine } from "../speech.ts";
import { LID, MODEL, PARA, VAD, wasmName } from "./model.ts";
import { TinyAsr } from "./tinyasr.ts";

const BEAM = 4;
const gunzip = async (b: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());

export const start: StartEngine = async (files, threads, { langs }) => {
  const [model, vad, para, lid] = await Promise.all([MODEL, VAD, PARA, LID].map((n) => gunzip(files.get(n)!)));
  const x = await TinyAsr.create(files.get(wasmName(threads))!, threads);
  x.load(model, vad, para);
  return new Tiny(x, lid, vad, langs);
};

/** A class, so that nothing here holds on to the files once they are loaded. */
class Tiny implements Engine {
  private x: TinyAsr;
  private lid: Uint8Array;
  private vad: Uint8Array;
  private langs: readonly string[];
  constructor(x: TinyAsr, lid: Uint8Array, vad: Uint8Array, langs: readonly string[]) { this.x = x; this.lid = lid; this.vad = vad; this.langs = langs; }

  detect(pcm: Float32Array) { return this.x.detect(this.lid, this.vad, pcm, this.langs); }
  transcribe(lang: string, tuning?: Record<string, number>) { return this.x.open(lang, tuning?.beam ?? BEAM); }
  listen(lang: string) {
    const s = this.x.listen(lang);
    return {
      push(pcm: Float32Array) {
        const news: { words: RawWord[]; open?: RawWord[] } = { words: [] };
        for (const n of s.push(pcm)) {
          if (n.type === "commit") { news.words.push(...n.words); news.open = []; }
          else if (n.type === "partial") news.open = [...n.open, ...n.tail];
        }
        return news;
      },
      free: s.free,
    };
  }
}
