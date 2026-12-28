// tinyasr's C API over WebAssembly, with helper threads where the page is cross-origin isolated.
// The threading protocol follows web/index.html of tinyasr (GPL-3.0-or-later, https://github.com/dkaraush/tinyasr).
import type { RawWord } from "../../shared/transcript.ts";

type Fn = (...a: number[]) => number;
export type Exports = Record<string, Fn> & {
  memory?: WebAssembly.Memory;
  __stack_pointer: WebAssembly.Global; __tls_size: WebAssembly.Global;
};
export interface HelperInit { mod: WebAssembly.Module; memory: WebAssembly.Memory; ctl: Int32Array; top: number; tls: number }

export type LiveNews = { type: "commit" | "replace"; words: RawWord[] } | { type: "partial"; open: RawWord[]; tail: RawWord[] } | { type: "eou" };

// Fewer second thoughts about the open sentence. Without it, one thread was up to 6 s behind the voice; with it, 2.4 s (a 4-core server, 25 s of speech)
const LOW_CPU = 1;
const now = () => performance.now() / 1000;
const SPIN = 2000, STACK = 1 << 20;

export class TinyAsr {
  threads = 1;
  private x!: Exports;
  private memory!: WebAssembly.Memory;
  private model = 0;
  private lid = 0;

  static async create(wasm: BufferSource, threads: number): Promise<TinyAsr> {
    const t = new TinyAsr();
    const mod = await WebAssembly.compile(wasm);
    if (threads > 1) await t.startThreads(mod, threads);
    else {
      t.x = (await WebAssembly.instantiate(mod, { env: { now } })).exports as unknown as Exports;
      t.memory = t.x.memory!;
    }
    return t;
  }

  private async startThreads(mod: WebAssembly.Module, threads: number) {
    const memory = (this.memory = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true }));
    // step, count, next task, helpers done, task, context
    const ctl = new Int32Array(new SharedArrayBuffer(64)), H = threads - 1;
    let run: Fn;
    const parallel_for = (n: number, task: number, ctx: number) => {
      ctl[1] = n; ctl[4] = task; ctl[5] = ctx; Atomics.store(ctl, 2, 0); Atomics.store(ctl, 3, 0);
      Atomics.add(ctl, 0, 1); Atomics.notify(ctl, 0);
      for (;;) { const i = Atomics.add(ctl, 2, 1); if (i >= n) break; run(task, ctx, i); }
      for (let k = 0, done; (done = Atomics.load(ctl, 3)) < H; k++) if (k > SPIN) Atomics.wait(ctl, 3, done, 1);
    };
    const x = (this.x = (await WebAssembly.instantiate(mod, { env: { memory, now, parallel_for } })).exports as unknown as Exports);
    run = x.tinyasr_web_task;
    const helpers: Worker[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await new Promise<void>((ok, fail) => {
        let up = 0;
        timer = setTimeout(() => fail(new Error("helper threads did not start")), 10_000);
        for (let k = 0; k < H; k++) {
          const w = new Worker(new URL("./helper.worker.ts", import.meta.url), { type: "module" });
          helpers.push(w);
          w.onerror = (e) => fail(new Error(e.message || "helper thread failed"));
          w.onmessage = () => { if (++up === H) ok(); };
          w.postMessage({ mod, memory, ctl, top: x.tinyasr_alloc(STACK) + STACK, tls: x.tinyasr_alloc(x.__tls_size.value) } satisfies HelperInit);
        }
      });
    } catch (e) { helpers.forEach((w) => w.terminate()); throw e; } finally { clearTimeout(timer); }
    this.threads = threads;
  }

  // Views are made on every access: any allocation can grow the memory and detach the old buffer
  private bytes() { return new Uint8Array(this.memory.buffer); }
  private put(b: Uint8Array): [number, number] { const p = this.x.tinyasr_alloc(b.length); this.bytes().set(b, p); return [p, b.length]; }
  private free([p, n]: [number, number]) { this.x.tinyasr_dealloc(p, n); }
  private str(p: number) {
    if (!p) return null;
    const m = this.bytes(); let e = p; while (m[e]) e++;
    return new TextDecoder().decode(m.slice(p, e));
  }
  private withCstr<T>(s: string, f: (p: number) => T): T { const b = this.put(new TextEncoder().encode(s + "\0")); try { return f(b[0]); } finally { this.free(b); } }
  private withPcm<T>(a: Float32Array, f: (p: number) => T): T {
    const n = a.length * 4, p = this.x.tinyasr_alloc(n);
    new Float32Array(this.memory.buffer, p, a.length).set(a);
    try { return f(p); } finally { this.x.tinyasr_dealloc(p, n); }
  }
  private checked(f: (err: number, n: number) => number): number {
    const err = this.x.tinyasr_alloc(512); this.bytes()[err] = 0;
    try {
      const p = f(err, 512);
      if (!p) throw new Error(this.str(err) || "tinyasr failed");
      return p;
    } finally { this.x.tinyasr_dealloc(err, 512); }
  }

  load(model: Uint8Array, vad: Uint8Array, para: Uint8Array) {
    const a = this.put(model), v = this.put(vad), p = this.put(para);
    try {
      this.model = this.checked((e, n) => this.x.tinyasr_load(...a, ...v, e, n));
      this.checked((e, n) => this.x.tinyasr_set_para(this.model, ...p, e, n));
    } finally { this.free(a); this.free(v); this.free(p); }
    if (this.threads > 1) this.x.tinyasr_set_parallel_for(this.model, this.x.tinyasr_web_parallel_for(), 0, this.threads);
  }

  /** The spoken language, among the candidates. Null when there is no speech. */
  detect(lid: Uint8Array, vad: Uint8Array, pcm: Float32Array, candidates: readonly string[]): { lang: string; confidence: number } | null {
    if (!this.lid) {
      const a = this.put(lid), v = this.put(vad);
      this.lid = this.x.tinylid_load(...a);
      if (this.lid) this.x.tinylid_set_vad(this.lid, ...v);
      this.free(a); this.free(v);
      if (!this.lid) throw new Error("tinylid did not load");
    }
    const out = this.x.tinyasr_alloc(36);
    try {
      const rc = this.withCstr(candidates.join(","), (c) => this.withPcm(pcm, (p) => this.x.tinylid_detect(this.lid, p, pcm.length, c, out, 32, out + 32)));
      return rc === 1 ? { lang: this.str(out)!, confidence: new Float32Array(this.memory.buffer, out + 32, 1)[0] } : null;
    } finally { this.x.tinyasr_dealloc(out, 36); }
  }

  /** Live audio: final words, and the ones of the open sentence, which are replaced each time. */
  listen(lang: string) {
    const s = this.withCstr(lang, (l) => this.checked((e, n) => this.x.tinyasr_session_new(this.model, l, this.x.tinyasr_clock(), 1, LOW_CPU, e, n)));
    return {
      push: (pcm: Float32Array): LiveNews[] => JSON.parse(this.withPcm(pcm, (p) => this.str(this.x.tinyasr_session_push(s, p, pcm.length))) ?? "[]"),
      free: () => { this.x.tinyasr_session_free(s); },
    };
  }

  open(lang: string, beam: number) {
    const f = this.withCstr(lang, (l) => this.checked((e, n) => this.x.tinyasr_file_new(this.model, l, beam, e, n)));
    const drain = (): RawWord[] => {
      const words: RawWord[] = [];
      for (let r; (r = this.x.tinyasr_file_next(f));) words.push(...JSON.parse(this.str(r)!));
      return words;
    };
    return {
      push: (pcm: Float32Array) => { this.withPcm(pcm, (p) => this.x.tinyasr_file_push(f, p, pcm.length)); return drain(); },
      finish: () => { this.x.tinyasr_file_finish(f); const w = drain(); this.x.tinyasr_file_free(f); return w; },
    };
  }
}

export function concat(parts: Float32Array[], n: number) {
  const out = new Float32Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
