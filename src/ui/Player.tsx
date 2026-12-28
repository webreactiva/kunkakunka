import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { useI18n } from "../i18n/index.ts";
import { clock } from "../lib/format.ts";
import { Wave } from "./Wave.tsx";

export interface PlayerHandle { playFrom(s: number): void }
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

export function Player({ ref, src, peaks, duration, onTime }: { ref: Ref<PlayerHandle>; src: string; peaks: number[]; duration: number; onTime: (s: number) => void }) {
  const { t } = useI18n(), a = useRef<HTMLAudioElement>(null), [on, setOn] = useState(false), [at, setAt] = useState(0), [rate, setRate] = useState(1);
  const total = duration || 1;
  useImperativeHandle(ref, () => ({ playFrom(s) { const el = a.current!; el.currentTime = s; void el.play().catch(() => {}); } }), []);
  useEffect(() => { a.current!.playbackRate = rate; }, [rate, src]);
  useEffect(() => {
    if (!on) return;
    let f = 0;
    const tick = () => { const s = a.current?.currentTime ?? 0; setAt(s); onTime(s); f = requestAnimationFrame(tick); };
    tick();
    return () => cancelAnimationFrame(f);
  }, [on, onTime]);
  const go = (s: number) => { a.current!.currentTime = s; setAt(s); onTime(s); };
  return (
    <div className="player">
      <audio ref={a} src={src} preload="metadata" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => setOn(false)} />
      <button className="play" onClick={() => (on ? a.current!.pause() : void a.current!.play().catch(() => {}))}>{on ? t.pausePlayback : t.play}</button>
      <div className="track">
        <Wave peaks={peaks} bars={72} played={Math.round((at / total) * 72) / 72} />
        <input type="range" min={0} max={total} step={0.1} value={Math.min(at, total)} aria-label={t.position} aria-valuetext={clock(at)} onChange={(e) => go(+e.target.value)} />
      </div>
      <span className="time">{clock(at)}</span>
      <button className="plain" aria-label={`${t.speed}: ${rate}×`} onClick={() => setRate(SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length])}>{rate}×</button>
    </div>
  );
}
