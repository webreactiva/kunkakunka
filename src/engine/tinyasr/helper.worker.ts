// A helper thread: the same module over the shared memory, with its own stack and thread-local storage.
import type { Exports, HelperInit } from "./tinyasr.ts";

onmessage = async ({ data: { mod, memory, ctl, top, tls } }: MessageEvent<HelperInit>) => {
  const env = { memory, now: () => performance.now() / 1000, parallel_for: () => { throw new Error("nested parallel step"); } };
  const x = (await WebAssembly.instantiate(mod, { env })).exports as unknown as Exports;
  x.__stack_pointer.value = top;
  x.__wasm_init_tls(tls);
  let seen = 0;
  postMessage("up");
  for (;;) {
    for (let k = 0; Atomics.load(ctl, 0) === seen; k++) if (k > 2000) Atomics.wait(ctl, 0, seen);
    seen = Atomics.load(ctl, 0);
    const n = ctl[1], task = ctl[4], ctx = ctl[5];
    for (;;) { const i = Atomics.add(ctl, 2, 1); if (i >= n) break; x.tinyasr_web_task(task, ctx, i); }
    Atomics.add(ctl, 3, 1); Atomics.notify(ctl, 3);
  }
};
