// Starts tinyasr in a worker: with threads, or with one if they fail.
import { AssetError, loadAssets } from "./assets.ts";
import { TinyAsr } from "./tinyasr.ts";

export async function boot(threads: number, onProgress: (done: number, total: number) => void) {
  const start = async (n: number) => {
    const { wasm, model, vad, para, lid, kept } = await loadAssets(n, onProgress);
    const x = await TinyAsr.create(wasm, n);
    x.load(model, vad, para);
    return { x, lid, vad, kept };
  };
  // Threads can fail for reasons nobody can check beforehand, or their engine may not be here: one thread always works
  return start(threads).catch((e) => {
    if (threads === 1 || (e instanceof AssetError && e.code !== "download")) throw e;
    console.warn("one thread:", e);
    return start(1);
  });
}
