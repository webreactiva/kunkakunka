import { memo } from "react";

/** The real loudness of the note, in bars. `played` (0 to 1) fills it. */
export const Wave = memo(function Wave({ peaks, bars, played = 1 }: { peaks: number[]; bars: number; played?: number }) {
  const v = Array.from({ length: bars }, (_, i) => {
    const part = peaks.slice(Math.floor((i * peaks.length) / bars), Math.max(Math.floor((i * peaks.length) / bars) + 1, Math.floor(((i + 1) * peaks.length) / bars)));
    return part.length ? Math.max(...part) : 0;
  });
  return (
    <svg className="wave" viewBox={`0 0 ${bars * 3 - 1} 100`} preserveAspectRatio="none" aria-hidden="true">
      {v.map((p, i) => { const h = Math.max(4, p); return <rect key={i} x={i * 3} y={50 - h / 2} width="2" height={h} className={(i + 0.5) / bars <= played ? "on" : undefined} />; })}
    </svg>
  );
});
