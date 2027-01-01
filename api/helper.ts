// A helper thread of an engine, in Node: gives it the two names of a web worker that it uses.
import { parentPort, workerData } from "node:worker_threads";

const scope = globalThis as unknown as { onmessage: ((e: { data: unknown }) => void) | null; postMessage(m: unknown): void };
scope.onmessage = null;
scope.postMessage = (m) => parentPort!.postMessage(m);
await import(workerData as string);
parentPort!.on("message", (data) => scope.onmessage?.({ data }));
