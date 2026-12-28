// Without an account: a few transcriptions a day and a maximum length. The server counts them by connection; offline, the device does.
import { createAtom } from "@tanstack/react-store";
import type { Demo } from "../../shared/api.ts";
import { call, codeOf } from "./net.ts";
import { user } from "./store.ts";

const KEY = "demo", today = () => new Date().toISOString().slice(0, 10);
function kept(): Demo {
  const s = typeof window === "undefined" ? null : localStorage.getItem(KEY);
  if (!s) return { minutes: 15, perDay: 3, left: 3 };
  const { day, ...d } = JSON.parse(s) as Demo & { day: string };
  return day === today() ? d : { ...d, left: d.perDay };
}
export const demo = createAtom<Demo>(kept());
const keep = (d: Demo) => { localStorage.setItem(KEY, JSON.stringify({ ...d, day: today() })); demo.set(d); };

/** What the server says. What was used here offline still counts. */
export function learnDemo(d: Demo) {
  const old = kept();
  keep({ ...d, left: d.perDay === old.perDay ? Math.min(d.left, old.left) : d.left });
}
export const maxSeconds = () => (user.get() ? 0 : demo.get().minutes * 60);
export const demoSpent = () => { const d = kept(); return !user.get() && d.perDay > 0 && !d.left; };

/** Counts one transcription. False if there are none left today. */
export async function takeDemo(): Promise<boolean> {
  const d = kept();
  if (user.get() || !d.perDay) return true;
  if (!d.left) { keep(d); return false; }
  if (navigator.onLine) try {
    const { body } = await call<Demo>("/api/demo", { method: "POST" });
    keep({ ...body, left: Math.min(body.left, d.left - 1) });
    return true;
  } catch (e) {
    if (codeOf(e) === "demo-limit") { keep({ ...d, left: 0 }); return false; }
  }
  keep({ ...d, left: d.left - 1 });
  return true;
}
