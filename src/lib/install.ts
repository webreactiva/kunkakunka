// Installing the app. Chromium asks when we say so; Safari has no way to ask, so people get the steps.
import { createAtom } from "@tanstack/react-store";

interface InstallEvent extends Event { prompt(): Promise<{ outcome: "accepted" | "dismissed" }> }
/** `ask`: the browser can do it. `ios`, `mac`: by hand in Safari. Null: it is installed already, or there is no way. */
export type Install = "ask" | "ios" | "mac" | null;

let event: InstallEvent | null = null;
function byHand(): Install {
  if (typeof window === "undefined" || installed()) return null;
  const ua = navigator.userAgent;
  // An iPad says it is a Mac, but a Mac has no touch screen
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  // "Add to Dock" came with Safari 17
  return /Macintosh/.test(ua) && Number(/Version\/(\d+).*Safari/.exec(ua)?.[1] ?? 0) >= 17 && !/Chrom/.test(ua) ? "mac" : null;
}
function installed() { return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true; }
export const install = createAtom<Install>(byHand());

if (typeof window !== "undefined") {
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); event = e as InstallEvent; install.set("ask"); });
  addEventListener("appinstalled", () => { event = null; install.set(null); });
}
export async function askInstall() {
  const e = event;
  event = null;
  install.set(null); // the browser lets us use each event once; if they say no, it may send another
  await e?.prompt();
}
