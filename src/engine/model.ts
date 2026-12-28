// The speech model on this device: whether it is here, and getting it before it is needed.
import { createAtom } from "@tanstack/react-store";
import { keepAwake } from "../lib/awake.ts";
import { client } from "../lib/query.ts";
import { downloadSize, isDownloaded, removeDownloads } from "./assets.ts";
import type { EngineEvent, FetchJob } from "./protocol.ts";
import { threads } from "./threads.ts";

export const MODEL_MB = Math.round(downloadSize / 1e6);
export const modelQuery = { queryKey: ["model"], queryFn: () => isDownloaded(threads()), networkMode: "always", staleTime: 0 } as const;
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
      w.postMessage({ type: "fetch", threads: threads() } satisfies FetchJob);
    });
  } finally { w.terminate(); awake(); downloading.set(null); void changed(); }
}
export async function deleteModel() { await removeDownloads(); await changed(); }
export { changed as modelChanged };
