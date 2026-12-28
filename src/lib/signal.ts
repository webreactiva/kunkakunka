import { useSyncExternalStore } from "react";

export interface Signal<T> { get(): T; set(v: T): void; subscribe(f: () => void): () => void }
export function signal<T>(value: T): Signal<T> {
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(v) { if (Object.is(v, value)) return; value = v; subs.forEach((f) => f()); },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
  };
}
export const useSignal = <T,>(s: Signal<T>) => useSyncExternalStore(s.subscribe, s.get, s.get);
