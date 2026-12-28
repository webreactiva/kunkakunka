import { useSelector } from "@tanstack/react-store";
import { kind } from "../lib/mode.ts";
import { user } from "../lib/store.ts";
export function useKind() {
  const k = useSelector(kind), u = useSelector(user), mode = k?.mode ?? "demo";
  return { mode, open: !!k?.open, user: u, demo: mode === "demo" && !u, locked: mode === "private" && !u, known: !!k };
}
