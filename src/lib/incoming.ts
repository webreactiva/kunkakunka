// Audio that comes from outside the app: shared from another one (Android) or opened with a double click (installed on a computer).
interface LaunchParams { files?: readonly FileSystemFileHandle[] }
declare global { interface Window { launchQueue?: { setConsumer(f: (p: LaunchParams) => void): void } } }

/** Where the service worker leaves what is shared. */
const SHARED = "shared";

export async function receive(open: (files: File[]) => Promise<void>) {
  window.launchQueue?.setConsumer(async ({ files }) => {
    if (files?.length) await open(await Promise.all(files.map((h) => h.getFile())));
  });
  if (!("caches" in window) || !(await caches.has(SHARED))) return;
  const c = await caches.open(SHARED), files: File[] = [];
  for (const k of await c.keys()) {
    const r = await c.match(k);
    if (r) files.push(new File([await r.blob()], decodeURIComponent(r.headers.get("x-name") ?? ""), { type: r.headers.get("content-type") ?? "" }));
  }
  // Deleted only when they are notes: if there is no space, the next start tries again
  await open(files);
  await caches.delete(SHARED);
}
