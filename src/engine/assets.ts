// tinyasr's files: downloaded once, checked against their hash and kept in the Cache API.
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

const needed = (threads: number): Name[] => [wasmName(threads), ...MODELS];
export const downloadSize = manifest.files["tinyasr-mt-relaxed.wasm"].bytes + MODELS.reduce((n, m) => n + manifest.files[m].bytes, 0);

export async function isDownloaded(threads: number): Promise<boolean> {
  if (!("caches" in self) || !(await caches.has(CACHE))) return false;
  const c = await caches.open(CACHE);
  return (await Promise.all(needed(threads).map((n) => c.match(url(n))))).every(Boolean);
}

export async function removeDownloads() {
  for (const k of await caches.keys()) if (k.startsWith("asr-")) await caches.delete(k);
}

export async function loadAssets(threads: number, onProgress: (done: number, total: number) => void) {
  const cache = await caches.open(CACHE);
  for (const k of await caches.keys()) if (k.startsWith("asr-") && k !== CACHE) await caches.delete(k);
  const names = needed(threads);
  const hits = await Promise.all(names.map((n) => cache.match(url(n))));
  const total = names.reduce((s, n, i) => s + (hits[i] ? 0 : manifest.files[n].bytes), 0);
  let done = 0;
  const get = async (n: Name, hit: Response | undefined) => {
    if (hit) return new Uint8Array(await hit.arrayBuffer());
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
    // A full disk is no reason to stop: the file is just downloaded again next time
    await cache.put(url(n), new Response(body, { headers: { "content-type": "application/octet-stream" } })).catch(() => {});
    return body;
  };
  const [wasm, model, vad, para, lid] = await Promise.all(names.map((n, i) => get(n, hits[i])));
  return { wasm, model: await gunzip(model), vad: await gunzip(vad), para: await gunzip(para), lid: await gunzip(lid) };
}

const gunzip = async (b: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
