import { useFormatForAria } from "@tanstack/react-hotkeys";
import { Pause, Play } from "pixelarticons/react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { useI18n } from "../i18n/index.ts";
import { clock } from "../lib/format.ts";
import { KEYS } from "../lib/keys.ts";
import { soundFor } from "../lib/session.ts";
import { Wave } from "./Wave.tsx";

export interface PlayerHandle { playFrom(s: number): void; toggle(): void }
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

export function Player({ ref, src, onFail, peaks, duration, onTime, onSeek }: { ref: Ref<PlayerHandle>; src: string; /** The browser cannot play it. */ onFail: () => void; peaks: number[]; duration: number; onTime: (s: number) => void; onSeek: (s: number) => void }) {
  const { t } = useI18n(), a = useRef<HTMLAudioElement>(null), [on, setOn] = useState(false), [at, setAt] = useState(0), [rate, setRate] = useState(1);
  const total = duration || 1, track = useRef<HTMLDivElement>(null), [cols, setCols] = useState(0), aria = useFormatForAria();
  // As many columns of pixels as fit
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setCols(Math.floor((e.contentRect.width + 1) / 4)));
    o.observe(track.current!);
    return () => o.disconnect();
  }, []);
  // What it cannot play arrives at onError; here, only that someone pressed pause before it started
  const play = () => { soundFor("playback"); void a.current!.play().catch((e) => console.warn("play:", e)); };
  const toggle = () => { if (a.current!.paused) play(); else a.current!.pause(); };
  useImperativeHandle(ref, () => ({ playFrom(s) { a.current!.currentTime = s; play(); }, toggle }), []);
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
      <audio ref={a} src={src} preload="metadata" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => setOn(false)} onError={onFail} />
      <div className="track" ref={track}>
        <Wave peaks={peaks} cols={cols} rows={14} played={Math.round((at / total) * cols) / (cols || 1)} />
        <input type="range" min={0} max={total} step={0.1} value={Math.min(at, total)} aria-label={t.position} aria-valuetext={clock(at)} onChange={(e) => go(+e.target.value)} onPointerUp={(e) => onSeek(+e.currentTarget.value)} onKeyUp={(e) => { if (/^(Arrow|Page|Home|End)/.test(e.key)) onSeek(+e.currentTarget.value); }} />
      </div>
      <button className="main" onClick={toggle} aria-keyshortcuts={aria(KEYS.play)}>{on ? <Pause /> : <Play />}{on ? t.pausePlayback : t.play}</button>
      <span className="time">{clock(at)}</span>
      <button aria-label={`${t.speed}: ${rate}×`} onClick={() => setRate(SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length])}>{rate}×</button>
    </div>
  );
}
