// How this copy is used (MODE, in the server). The last answer is kept here, because the app also starts offline.
import { createAtom } from "@tanstack/react-store";
import type { Config, Mode } from "../../shared/api.ts";
import { user } from "./store.ts";

/** The one person of a copy without accounts, as the server calls them. */
export const LOCAL = "local";
export interface Kind { mode: Mode; open: boolean }
const KEY = "mode";
const kept = (): Kind | null => { if (typeof window === "undefined") return null; try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } };
/** Null until the server has answered once. */
export const kind = createAtom<Kind | null>(kept());
export function learnKind({ mode, open }: Config) {
  const old = kind.get();
  if (old?.mode === mode && old.open === open) return;
  localStorage.setItem(KEY, JSON.stringify({ mode, open }));
  kind.set({ mode, open });
}
/** The limits of the demo only exist in the demo, and only without an account. */
export const inDemo = () => (kind.get()?.mode ?? "demo") === "demo" && !user.get();
