/** Loudness of the recording in a fixed number of bars, without knowing its length in advance. */
export function peakMeter(bars = 80) {
  let per = 1600, cur = 0, inCur = 0, out: number[] = [];
  return {
    push(pcm: Float32Array) {
      for (const v of pcm) {
        cur += v * v;
        if (++inCur < per) continue;
        out.push(cur / per); cur = 0; inCur = 0;
        if (out.length < bars * 2) continue;
        out = Array.from({ length: bars }, (_, i) => (out[2 * i] + out[2 * i + 1]) / 2);
        per *= 2;
      }
    },
    /** 0 to 100, relative to the loudest bar. */
    result() {
      const rms = out.map(Math.sqrt), max = Math.max(...rms, 1e-4);
      return rms.map((v) => Math.round((v / max) * 100));
    },
  };
}
