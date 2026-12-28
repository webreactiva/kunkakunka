// Starts the engine of a model in a worker: with threads, or with one if they fail.
import { AssetError, download } from "./assets.ts";
import { engineOf } from "./engines.ts";
import type { SpeechModel } from "./speech.ts";

export async function boot(model: SpeechModel, threads: number, onProgress: (done: number, total: number) => void) {
  const open = async (n: number) => {
    const { files, kept } = await download(model, n, onProgress), start = await engineOf(model);
    return { engine: await start(files, n, model), threads: n, kept };
  };
  // Threads can fail for reasons nobody can check beforehand, or their engine may not be here: one thread always works
  return open(threads).catch((e) => {
    if (threads === 1 || (e instanceof AssetError && e.code !== "download")) throw e;
    console.warn("one thread:", e);
    return open(1);
  });
}
