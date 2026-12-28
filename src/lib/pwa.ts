import { messages } from "../i18n/index.ts";
import { recorder } from "./recorder.ts";
import { toast } from "./toast.ts";

/** Works offline from the second visit. A new version waits until the user says so. */
export function registerWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  let asked = false;
  void sw.register("/sw.js").then((reg) => {
    const offer = () => {
      if (!reg.waiting || !sw.controller || recorder.get().phase !== "off") return;
      const t = messages();
      toast(t.updateReady, { label: t.reload, run: () => { asked = true; reg.waiting?.postMessage("activate"); } }, Infinity);
    };
    offer();
    // Only when it has just been installed. The first one goes on to take over the page, and Safari still has it as waiting meanwhile
    reg.addEventListener("updatefound", () => { const w = reg.installing; w?.addEventListener("statechange", () => { if (w.state === "installed") offer(); }); });
    setInterval(() => void reg.update().catch(() => {}), 3_600_000);
  }, (e) => console.warn("service worker:", e));
  sw.addEventListener("controllerchange", () => { if (asked) location.reload(); });
}
