import { createAtom } from "@tanstack/react-store";
export interface Toast { id: number; text: string; action?: { label: string; run: () => void } }
export const toasts = createAtom<Toast[]>([]);
let id = 0;
export function toast(text: string, action?: Toast["action"], ms = action ? 12_000 : 5000) {
  const t = { id: ++id, text, action };
  toasts.set([...toasts.get().slice(-2), t]);
  if (ms < Infinity) setTimeout(() => dismiss(t.id), ms);
}
export const dismiss = (i: number) => toasts.set(toasts.get().filter((t) => t.id !== i));
