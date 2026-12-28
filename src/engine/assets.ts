// The files of the speech models: downloaded once, checked against their hash and kept on the device.
// They go to the Cache API or, where that fails, to IndexedDB. A browser can refuse, so what was written is read back.
import { openDB } from "idb";
import { models } from "./models.ts";
import type { SpeechModel } from "./speech.ts";

const cacheOf = (m: SpeechModel) => `asr-${m.manifest.version}`;
const folder = (m: SpeechModel) => `/asr/${m.manifest.version}/`;
const url = (m: SpeechModel, n: string) => folder(m) + n;
const bytes = (m: SpeechModel, files: string[]) => files.reduce((s, n) => s + m.manifest.files[n].bytes, 0);
export const downloadSize = (m: SpeechModel, threads: number) => bytes(m, m.needs(threads));

export class AssetError extends Error {
  code: "download" | "corrupt-model";
  constructor(code: "download" | "corrupt-model", detail: string) { super(detail); this.code = code; }
}

const db = () => openDB("asr", 1, { upgrade(d) { d.createObjectStore("files"); } });
const names = async (m: SpeechModel): Promise<Set<string>> => {
  const cached = await caches.open(cacheOf(m)).then((c) => c.keys()).catch(() => []);
  const d = await db().catch(() => null), stored = (await d?.getAllKeys("files").catch(() => [])) ?? [];
  d?.close();
  return new Set([...cached.map((r) => new URL(r.url).pathname), ...stored.map(String)]);
};
async function read(m: SpeechModel, n: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const whole = (b: ArrayBuffer | undefined) => (b?.byteLength === m.manifest.files[n].bytes ? new Uint8Array(b) : null);
  const cached = await caches.open(cacheOf(m)).then((c) => c.match(url(m, n))).then((r) => r?.arrayBuffer()).then(whole).catch(() => null);
  if (cached) return cached;
  const d = await db().catch(() => null), stored = whole(await d?.get("files", url(m, n)).catch(() => undefined));
  d?.close();
  return stored;
}
async function keep(m: SpeechModel, n: string, body: Uint8Array<ArrayBuffer>): Promise<boolean> {
  try {
    const c = await caches.open(cacheOf(m));
    await c.put(url(m, n), new Response(body, { headers: { "content-type": "application/octet-stream" } }));
    if ((await (await c.match(url(m, n)))?.blob())?.size === body.length) return true;
    await c.delete(url(m, n));
  } catch (e) { console.warn("cache:", n, e); }
  try {
    const d = await db();
    await d.put("files", body.buffer, url(m, n));
    d.close();
    return true;
  } catch (e) { console.warn("indexeddb:", n, e); return false; }
}

/** Everything that is needed to transcribe without a connection. One thread is enough. */
export async function isDownloaded(m: SpeechModel, threads: number): Promise<boolean> {
  const have = await names(m);
  return [threads, 1].some((t) => m.needs(t).every((n) => have.has(url(m, n))));
}

/** Leaves only the files of these models: what older versions of the app left goes too. */
async function keepOnly(stay: readonly SpeechModel[]) {
  for (const k of await caches.keys()) if (k.startsWith("asr-") && !stay.some((m) => cacheOf(m) === k)) await caches.delete(k);
  const d = await db();
  for (const k of await d.getAllKeys("files")) if (!stay.some((m) => String(k).startsWith(folder(m)))) await d.delete("files", k);
  d.close();
}
export const removeDownloads = (m: SpeechModel) => keepOnly(models().filter((o) => o.id !== m.id));

type Progress = (done: number, total: number) => void;

/** `kept`: false if the browser did not let us keep them, and the next time they have to be downloaded again. */
export async function download(m: SpeechModel, threads: number, onProgress: Progress) {
  await keepOnly(models()).catch(() => {});
  const files = new Map<string, Uint8Array<ArrayBuffer>>(), needed = m.needs(threads), missing: string[] = [];
  for (const n of needed) { const b = await read(m, n); if (b) files.set(n, b); else missing.push(n); }
  // Threads can fail one day, maybe offline: what one thread needs is kept too
  const have = await names(m), spare = m.needs(1).filter((n) => !needed.includes(n) && !have.has(url(m, n)));
  const total = bytes(m, [...missing, ...spare]);
  let done = 0, kept = true;
  const get = async (n: string) => {
    const want = m.manifest.files[n];
    let body: Uint8Array<ArrayBuffer>;
    try {
      const res = await fetch(url(m, n));
      if (!res.ok || !res.body) throw new Error(`${res.status}`);
      body = new Uint8Array(want.bytes);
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
    if (hash !== want.sha256) throw new AssetError("corrupt-model", n);
    // A full disk is no reason to stop: this time it works from memory
    if (!(await keep(m, n, body))) kept = false;
    return body;
  };
  await Promise.all([
    ...missing.map(async (n) => files.set(n, await get(n))),
    ...spare.map((n) => get(n).catch((e) => console.warn("spare engine:", e))),
  ]);
  return { files, kept };
}
