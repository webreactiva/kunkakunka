// The speech model of this device: which one, whether it is here, and getting it before it is needed.
import { createAtom } from "@tanstack/react-store";
import { keepAwake } from "../lib/awake.ts";
import { client } from "../lib/query.ts";
import { locale } from "../i18n/index.ts";
import { downloadSize, isDownloaded, removeDownloads } from "./assets.ts";
import { modelOf } from "./models.ts";
import type { EngineEvent, FetchJob } from "./protocol.ts";
import type { SpeechModel } from "./speech.ts";
import { threads } from "./threads.ts";

const CHOSEN = "speech-model", LANG = "live-lang";
export const speechModel = createAtom<SpeechModel>(modelOf(typeof window === "undefined" ? null : localStorage.getItem(CHOSEN)));
export function chooseModel(id: string) { localStorage.setItem(CHOSEN, id); speechModel.set(modelOf(id)); }

export const modelMB = (m: SpeechModel) => Math.round(downloadSize(m, threads()) / 1e6);
export const modelQuery = (m: SpeechModel) => ({ queryKey: ["model", m.id], queryFn: () => isDownloaded(m, threads()), networkMode: "always", staleTime: 0 }) as const;

export const rememberLang = (l: string) => localStorage.setItem(LANG, l);
/** The language to start from: the last one known here, the one of the app, or the first of the model. */
export const likelyLang = (m: SpeechModel) => [localStorage.getItem(LANG), locale.get()].find((l) => l && m.langs.includes(l)) ?? m.langs[0];
/** What to transcribe in if nobody says. */
export const usualLang = (m: SpeechModel) => (m.detects ? "auto" : likelyLang(m));
const changed = () => Promise.all([["model"], ["space"]].map((queryKey) => client.invalidateQueries({ queryKey })));

/** Of the download asked for by hand, from 0 to 1. Null when there is none. */
export const downloading = createAtom<number | null>(null);

/** Asks the browser not to delete it on its own. It may say no; it is still worth asking. */
export const askToKeep = () => void navigator.storage?.persist?.().catch(() => {});

/** False if the browser did not let it stay. */
export async function getModel(): Promise<boolean> {
  downloading.set(0);
  askToKeep();
  const w = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" }), awake = keepAwake();
  try {
    return await new Promise((ok, fail) => {
      w.onerror = (e) => fail({ code: "engine", message: e.message });
      w.onmessage = ({ data: e }: MessageEvent<EngineEvent>) => {
        if (e.type === "download") downloading.set(e.done / e.total);
        else if (e.type === "fetched") ok(e.kept);
        else if (e.type === "error") fail(e);
      };
      w.postMessage({ type: "fetch", model: speechModel.get().id, threads: threads() } satisfies FetchJob);
    });
  } finally { w.terminate(); awake(); downloading.set(null); void changed(); }
}
export async function deleteModel() { await removeDownloads(speechModel.get()); await changed(); }
export { changed as modelChanged };
