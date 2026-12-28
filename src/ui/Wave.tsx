import { memo } from "react";

const CELL = 4; // 3 px lit and 1 px of gap, the same grain as the icons
/** Longer notes get longer waves: from 6 columns to 63, for 75 minutes. */
export const waveCols = (seconds: number) => Math.min(63, Math.max(6, Math.round(6.2 * Math.log2(1 + seconds / 4))));

/** The real loudness of the note, in pixels. `played` (0 to 1) lights it up. */
export const Wave = memo(function Wave({ peaks, cols, rows, played = 1 }: { peaks: number[]; cols: number; rows: number; played?: number }) {
  let on = "", off = "";
  for (let i = 0; i < cols; i++) {
    const from = Math.floor((i * peaks.length) / cols), to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / cols));
    const p = peaks.length ? Math.max(...peaks.slice(from, to)) : 0;
    // An even number of lit cells, so that it grows the same up and down
    const half = Math.max(1, Math.round((p / 100) * (rows / 2)));
    const d = `M${i * CELL} ${(rows / 2 - half) * CELL}h3v${half * 2 * CELL}h-3z`;
    if ((i + 0.5) / cols <= played) on += d; else off += d;
  }
  return <svg className="wave" width={Math.max(0, cols * CELL - 1)} height={rows * CELL - 1} aria-hidden="true"><path className="off" d={off} /><path d={on} /></svg>;
});
