// Once, after two transcriptions: a thank you, with the way to the repository. Never again on this browser.
import { createAtom } from "@tanstack/react-store";
import { recorder } from "./recorder.ts";
import { kind } from "./mode.ts";

const KEY = "transcribed", ENOUGH = 2;
export const thanking = createAtom(false);
export function transcribed() {
  const n = Number(localStorage.getItem(KEY) ?? 0);
  if (n < 0) return;
  localStorage.setItem(KEY, String(n + 1));
  // Not in the middle of something: the next one will do
  if (n + 1 < ENOUGH || recorder.get().phase !== "off" || document.querySelector("dialog[open]") || document.activeElement?.matches("input, textarea")) return;
  localStorage.setItem(KEY, "-1");
  thanking.set(true);
}

/** Where others can use it: this same address if it is open to everyone, and if not, the project. */
export const shareUrl = () => (kind.get()?.mode === "demo" ? location.origin : __REPO_URL__);
/** False if the link went to the clipboard, because this browser has nothing to share with. */
export async function share(text: string): Promise<boolean> {
  const url = shareUrl();
  if (navigator.share) try { await navigator.share({ title: "kunkakunka", text, url }); return true; } catch (e) { if ((e as DOMException).name === "AbortError") return true; }
  await navigator.clipboard.writeText(url);
  return false;
}
