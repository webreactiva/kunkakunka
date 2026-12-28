/// <reference lib="webworker" />
// The app shell, offline. The speech models have their own caches (src/engine/assets.ts); the API is never cached.
declare const self: ServiceWorkerGlobalScope;
declare const __FILES__: string[];
declare const __BUILD__: string;
const CACHE = `app-${__BUILD__}`, SHELL = "/_shell.html";

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(__FILES__.map((f) => new Request(f, { cache: "reload" }))))));
self.addEventListener("message", (e) => { if (e.data === "activate") void self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("app-") && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === "POST" && url.pathname === "/share") return e.respondWith(shared(e.request));
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/asr/")) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    return (await c.match(e.request.mode === "navigate" ? SHELL : url.pathname)) ?? fetch(e.request);
  })());
});
/** What another app shares waits in a cache until the page makes notes with it (src/lib/incoming.ts). */
async function shared(r: Request) {
  try {
    const c = await caches.open("shared");
    let i = 0;
    for (const f of (await r.formData()).getAll("files")) if (f instanceof File) await c.put(`/shared/${Date.now()}-${i++}`, new Response(f, { headers: { "content-type": f.type, "x-name": encodeURIComponent(f.name) } }));
  } catch (e) { console.error("share:", e); }
  return Response.redirect("/", 303);
}
export {};
