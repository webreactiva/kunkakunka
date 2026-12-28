import { canDecodeAudio, canEncodeAudio } from "mediabunny";
import { useQuery } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { speechModel, usualLang } from "../engine/model.ts";
import { canThread, hasRelaxedSimd, threads } from "../engine/threads.ts";
import type { EngineEvent, Job } from "../engine/protocol.ts";
import { useI18n } from "../i18n/index.ts";
import { user } from "../lib/store.ts";
import { toast } from "../lib/toast.ts";
import { SoundTest, type Heard } from "./SoundTest.tsx";
import { Back } from "./NotePage.tsx";

const CODECS = [["mp3", "mp3"], ["aac", "m4a, mp4, mov"], ["opus", "ogg, webm (WhatsApp)"], ["vorbis", "ogg"], ["flac", "flac"], ["pcm-s16", "wav"]] as const;

/** Phase 0 of the plan, on the device in your hand: what it supports and how fast it goes. */
export function Diagnostics() {
  const { t, locale } = useI18n(), u = useSelector(user), [log, setLog] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const { data: rows = [] } = useQuery({
    queryKey: ["device", locale], networkMode: "always",
    queryFn: async () => {
      const yes = (b: boolean) => (b ? t.yes : t.no);
      const est = await navigator.storage?.estimate?.();
      const r: [string, string][] = [
        ["Browser", navigator.userAgent],
        ["Cores", String(navigator.hardwareConcurrency)],
        ["Cross-origin isolated", yes(self.crossOriginIsolated)],
        ["Threads", canThread() ? String(threads()) : t.no],
        ["Relaxed SIMD", yes(hasRelaxedSimd())],
        ["Recording", typeof MediaRecorder === "undefined" ? t.no : ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].filter((m) => MediaRecorder.isTypeSupported(m)).join(", ") || t.no],
        ["Compress to Opus", yes(await canEncodeAudio("opus", { numberOfChannels: 1, sampleRate: 16000 }).catch(() => false))],
        ["Plays Opus", ["audio/webm;codecs=opus", "audio/mp4;codecs=opus"].map((m) => `${m.slice(6, 10).replace(";", "")}: ${document.createElement("audio").canPlayType(m) || t.no}`).join(", ")],
        ["Audio session", navigator.audioSession?.type ?? t.no],
        ["Free space", est?.quota ? `${Math.round((est.quota - (est.usage ?? 0)) / 1e6)} MB` : "?"],
      ];
      for (const [c, where] of CODECS) r.push([`Opens ${where}`, yes(await canDecodeAudio(c).catch(() => false))]);
      return r;
    },
  });

  const test = (source: Blob, name: string) => new Promise<void>((end) => {
    setBusy(true);
    const model = speechModel.get(), w = new Worker(new URL("../engine/engine.worker.ts", import.meta.url), { type: "module" });
    let ready = "", text = "";
    const finish = (line: string) => { setLog((l) => [...l, `${name}: ${line}`]); w.terminate(); setBusy(false); end(); };
    w.onerror = (e) => finish(`worker error: ${e.message}`);
    w.onmessage = ({ data: e }: MessageEvent<EngineEvent>) => {
      if (e.type === "ready") ready = `${e.threads} threads, ${model.name} ready in ${(e.loadMs / 1000).toFixed(1)} s`;
      if (e.type === "words" && text.length < 80) text = e.paragraphs.flat().map((x) => x[0]).join(" ").slice(0, 80);
      if (e.type === "error") finish(`${e.code}: ${e.detail}`);
      if (e.type === "done") finish(`${e.duration.toFixed(1)} s of audio in ${(e.ms / 1000).toFixed(1)} s, ${ready}, compressed copy ${e.audio ? `${Math.round(e.audio.size / 1000)} kB, it sounds` : "not good, the original is kept"}. "${text}"`);
    };
    w.postMessage({ type: "start", source, encode: true, asr: { model: model.id, lang: usualLang(model), threads: threads(), maxSeconds: 0 } } satisfies Job);
  });

  const [heard, setHeard] = useState<Heard>({});
  const report = [...rows.map(([k, v]) => `${k}: ${v}`), ...Object.entries(heard).map(([k, v]) => `Sound, ${k}: ${v}`), ...log].join("\n");
  return (
    <section className="page">
      <Back />
      <h1>{t.diagnostics}</h1>
      <p>{t.diagIntro}</p>
      <div className="row">
        <button className="main" disabled={busy} onClick={async () => test(await (await fetch("/sample.webm")).blob(), "sample")}>{busy ? t.diagRunning : t.diagRun}</button>
        {/* In the demo, only the sample: a file here would not be counted */}
        {u && <label className="button">{t.diagFile}<input type="file" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void test(f, f.name); e.target.value = ""; }} /></label>}
        <button onClick={() => void navigator.clipboard.writeText(report).then(() => toast(t.copied))}>{t.diagCopy}</button>
      </div>
      <ul className="log" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
      <SoundTest heard={heard} onHeard={setHeard} />
      <table><tbody>{rows.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table>
    </section>
  );
}
