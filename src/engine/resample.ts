export const RATE = 16000;

/** Streaming resampler to 16 kHz (windowed sinc, polyphase). Keeps the tail between chunks; flush() returns it. */
export function resampler(rate: number) {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const g = gcd(rate, RATE), L = RATE / g, M = rate / g;
  const cut = Math.min(1, L / M) * 0.95, H = Math.ceil(16 / cut);
  const phases = Array.from({ length: L }, (_, f) => {
    const k = new Float32Array(2 * H + 1);
    let sum = 0;
    for (let i = -H; i <= H; i++) {
      const t = i - f / L, a = Math.PI * t * cut;
      sum += k[i + H] = (Math.abs(a) < 1e-9 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos((Math.PI * t) / (H + 1)));
    }
    return k.map((v) => v / sum);
  });
  let buf = new Float32Array(H), base = -H, n = 0;
  const push = (pcm: Float32Array): Float32Array<ArrayBuffer> => {
    if (rate === RATE) return Float32Array.from(pcm);
    const b = new Float32Array(buf.length + pcm.length);
    b.set(buf); b.set(pcm, buf.length);
    // Outputs whose whole filter fits in what we have
    const last = b.length - (2 * H + 1) + H + base;
    const out = new Float32Array(Math.max(0, Math.floor(((last + 1) * L - 1) / M) - n + 1));
    let o = 0;
    for (; o < out.length; n++, o++) {
      const i0 = Math.floor((n * M) / L) - H - base, k = phases[(n * M) % L];
      let s = 0;
      for (let j = 0; j < k.length; j++) s += k[j] * b[i0 + j];
      out[o] = s;
    }
    const used = Math.max(0, Math.floor((n * M) / L) - H - base);
    buf = b.slice(used); base += used;
    return out;
  };
  return { push, flush: () => (rate === RATE ? new Float32Array(0) : push(new Float32Array(H))) };
}

export function concat(parts: Float32Array[], n: number) {
  const out = new Float32Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
