import { expect, it } from "vitest";
import { peakMeter } from "../src/engine/peaks.ts";
import { RATE, resampler } from "../src/engine/resample.ts";

const tone = (hz: number, rate: number, s: number) => Float32Array.from({ length: rate * s }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
function run(rate: number, pcm: Float32Array, step: number) {
  const r = resampler(rate), out: number[] = [];
  for (let i = 0; i < pcm.length; i += step) out.push(...r.push(pcm.subarray(i, i + step)));
  return [...out, ...r.flush()];
}
const rms = (a: number[]) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

it.each([8000, 16000, 22050, 44100, 48000])("resamples %i Hz keeping the length and the tone", (rate) => {
  const out = run(rate, tone(440, rate, 1), 1000), want = tone(440, RATE, 1);
  expect(Math.abs(out.length - RATE)).toBeLessThanOrEqual(1);
  const mid = out.slice(1000, 15000).map((v, i) => v - want[i + 1000]);
  expect(rms(mid)).toBeLessThan(0.02);
});
it("gives the same whatever the size of the pieces", () => {
  const pcm = tone(1000, 44100, 0.5);
  expect(run(44100, pcm, 1152)).toEqual(run(44100, pcm, 77));
});
it("removes what 16 kHz cannot hold", () => expect(rms(run(48000, tone(12000, 48000, 0.5), 1024).slice(500, 7000))).toBeLessThan(0.01));

it("draws the loudness in a bounded number of bars", () => {
  const m = peakMeter(80);
  for (let i = 0; i < 100; i++) m.push(new Float32Array(16000).fill(i < 50 ? 0.1 : 0.5));
  const p = m.result();
  expect(p.length).toBeGreaterThanOrEqual(80);
  expect(p.length).toBeLessThan(160);
  expect(p[2]).toBe(20);
  expect(p.at(-1)).toBe(100);
});
