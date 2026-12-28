// tinyasr's files: downloaded once, checked against their hash and kept on the device.
// They go to the Cache API or, where that fails, to IndexedDB. A browser can refuse, so what was written is read back.
import { openDB } from "idb";
import manifest from "../../shared/asr-assets.json";

type Name = keyof typeof manifest.files;
const CACHE = `asr-${manifest.commit.slice(0, 8)}`;
const url = (n: Name) => `/asr/${manifest.commit.slice(0, 8)}/${n}`;
const MODELS: Name[] = ["en-es-it-pt.tzf.gz", "silero_vad.onnx.gz", "tinypar.tpar.gz", "tinylid.bin.gz"];

export class AssetError extends Error {
  code: "download" | "corrupt-model";
  constructor(code: "download" | "corrupt-model", detail: string) { super(detail); this.code = code; }
}

// Smallest module with a relaxed SIMD instruction (i32x4.relaxed_trunc_f32x4_s)
const RELAXED = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11]);
export const hasRelaxedSimd = () => WebAssembly.validate(RELAXED);
export const canThread = () => self.crossOriginIsolated && typeof SharedArrayBuffer === "function";

const wasmName = (threads: number): Name =>
  `tinyasr${threads > 1 ? "-mt" : ""}${hasRelaxedSimd() ? "-relaxed" : ""}.wasm` as Name;

export const downloadSize = manifest.files["tinyasr-mt-relaxed.wasm"].bytes + MODELS.reduce((n, m) => n + manifest.files[m].bytes, 0);

const db = () => openDB("asr", 1, { upgrade(d) { d.createObjectStore("files"); } });
const names = async (): Promise<Set<string>> => {
  const cached = await caches.open(CACHE).then((c) => c.keys()).catch(() => []);
  const d = await db().catch(() => null), stored = (await d?.getAllKeys("files").catch(() => [])) ?? [];
  d?.close();
  return new Set([...cached.map((r) => new URL(r.url).pathname), ...stored.map(String)]);
};
async function read(n: Name): Promise<Uint8Array<ArrayBuffer> | null> {
  const whole = (b: ArrayBuffer | undefined) => (b?.byteLength === manifest.files[n].bytes ? new Uint8Array(b) : null);
  const cached = await caches.open(CACHE).then((c) => c.match(url(n))).then((r) => r?.arrayBuffer()).then(whole).catch(() => null);
  if (cached) return cached;
  const d = await db().catch(() => null), stored = whole(await d?.get("files", url(n)).catch(() => undefined));
  d?.close();
  return stored;
}
async function keep(n: Name, body: Uint8Array<ArrayBuffer>): Promise<boolean> {
  try {
    const c = await caches.open(CACHE);
    await c.put(url(n), new Response(body, { headers: { "content-type": "application/octet-stream" } }));
    if ((await (await c.match(url(n)))?.blob())?.size === body.length) return true;
    await c.delete(url(n));
  } catch (e) { console.warn("cache:", n, e); }
  try {
    const d = await db();
    await d.put("files", body.buffer, url(n));
    d.close();
    return true;
  } catch (e) { console.warn("indexeddb:", n, e); return false; }
}

/** Everything that is needed to transcribe without a connection. One thread is enough. */
export async function isDownloaded(threads: number): Promise<boolean> {
  const have = await names(), has = (n: Name) => have.has(url(n));
  return MODELS.every(has) && (has(wasmName(threads)) || has(wasmName(1)));
}

export async function removeDownloads() {
  for (const k of await caches.keys()) if (k.startsWith("asr-")) await caches.delete(k);
  const d = await db();
  await d.clear("files");
  d.close();
}

type Progress = (done: number, total: number) => void;

/** `kept`: false if the browser did not let us keep them, and the next time they have to be downloaded again. */
export async function download(threads: number, onProgress: Progress) {
  for (const k of await caches.keys().catch(() => [])) if (k.startsWith("asr-") && k !== CACHE) await caches.delete(k);
  const main = wasmName(threads), single = wasmName(1), files = new Map<Name, Uint8Array<ArrayBuffer>>(), missing: Name[] = [];
  for (const n of [main, ...MODELS]) { const b = await read(n); if (b) files.set(n, b); else missing.push(n); }
  // Threads can fail one day, maybe offline: the engine for one thread is kept too
  const spare = single !== main && !(await names()).has(url(single));
  const total = [...missing, ...(spare ? [single] : [])].reduce((s, n) => s + manifest.files[n].bytes, 0);
  let done = 0, kept = true;
  const get = async (n: Name) => {
    let body: Uint8Array<ArrayBuffer>;
    try {
      const res = await fetch(url(n));
      if (!res.ok || !res.body) throw new Error(`${res.status}`);
      body = new Uint8Array(manifest.files[n].bytes);
      let at = 0;
      for (const r = res.body.getReader(); ;) {
        const { done: end, value } = await r.read();
        if (end) break;
        if (at + value.length > body.length) throw new AssetError("corrupt-model", `${n}: longer than expected`);
        body.set(value, at); at += value.length; done += value.length;
        onProgress(done, total);
      }
    } catch (e) {
      if (e instanceof AssetError) throw e;
      throw new AssetError("download", `${n}: ${e}`);
    }
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", body))].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (hash !== manifest.files[n].sha256) throw new AssetError("corrupt-model", n);
    files.set(n, body);
    // A full disk is no reason to stop: this time it works from memory
    if (!(await keep(n, body))) kept = false;
  };
  await Promise.all([...missing.map(get), spare && get(single).catch((e) => console.warn("spare engine:", e))]);
  return { files, main, kept };
}

export async function loadAssets(threads: number, onProgress: Progress) {
  const { files, main, kept } = await download(threads, onProgress);
  const [model, vad, para, lid] = await Promise.all(MODELS.map((n) => gunzip(files.get(n)!)));
  return { wasm: files.get(main)!, model, vad, para, lid, kept };
}

const gunzip = async (b: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
