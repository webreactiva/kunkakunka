import { BARS } from "../lib/recorder.ts";

const CELL = 4, STEP = 3 * CELL, ROWS = 24, RANGE = 30;
/** Below this, in decibels, nothing is reaching the microphone. */
export const SILENCE = -70;

/** What the microphone hears right now. The loudest of the last seconds fills it, so a low voice is seen as well as a loud one. */
export function Meter({ levels }: { levels: number[] }) {
  const top = Math.max(-RANGE, ...levels);
  let d = "";
  for (let i = 0; i < BARS; i++) {
    const v = levels[levels.length - BARS + i] ?? -Infinity, half = Math.max(1, Math.round((Math.max(0, v - top + RANGE) / RANGE) * (ROWS / 2)));
    d += `M${i * STEP} ${(ROWS / 2 - half) * CELL}h7v${half * 2 * CELL}h-7z`;
  }
  return <svg className="wave" width={BARS * STEP - CELL} height={ROWS * CELL - 1} aria-hidden="true"><path d={d} /></svg>;
}
