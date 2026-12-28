import { useHotkey, useFormatForAria } from "@tanstack/react-hotkeys";
import { useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { Check, Download, FolderPlus, Mic, Pause, Play, Trash } from "pixelarticons/react";
import { useEffect, useRef } from "react";
import { processNew } from "../engine/jobs.ts";
import { endLive, startLive } from "../engine/live.ts";
import { messages, useI18n } from "../i18n/index.ts";
import { demo, maxSeconds } from "../lib/demo.ts";
import { clock, download } from "../lib/format.ts";
import { keepFocus } from "../lib/focus.ts";
import { KEYS } from "../lib/keys.ts";
import { pauseRecording, recorder, resumeRecording, startRecording, stopRecording, unsavedAudio } from "../lib/recorder.ts";
import { toast } from "../lib/toast.ts";
import { Meter, SILENCE } from "./Meter.tsx";

/** Recording, always within reach of the thumb. */
export function Dock({ onFiles }: { onFiles: (f: Iterable<File>) => void }) {
  const { t } = useI18n(), r = useSelector(recorder), navigate = useNavigate(), input = useRef<HTMLInputElement>(null), aria = useFormatForAria();

  const finish = async () => {
    const draft = endLive();
    try {
      const id = await stopRecording(true);
      // Finished before there was any sound to keep
      if (!id) { if (recorder.get().phase === "off") { toast(messages().tooShort); requestAnimationFrame(() => keepFocus()); } return; }
      await navigate({ to: "/n/$id", params: { id } });
      requestAnimationFrame(() => keepFocus());
      await processNew(id, draft);
    } catch (e) { console.error(e); }
  };
  const discard = () => { if (confirm(t.discardAsk)) { endLive(); void stopRecording(false).then(() => requestAnimationFrame(() => keepFocus())); } };
  const rescue = async () => { const b = await unsavedAudio(); if (b) download(b, `kunkakunka.${/mp4/.test(b.type) ? "m4a" : b.type.split("/")[1]}`); };
  const cut = () => {
    if (maxSeconds() && recorder.get().seconds > maxSeconds() - 2) toast(messages().demoCut(demo.get().minutes));
    void finish();
  };
  const start = async () => recorder.get().phase === "off" && startRecording(cut, maxSeconds(), startLive()).catch((e: Error) => { endLive(); toast(e.message === "micMissing" ? messages().micMissing : messages().micDenied); });
  const live = r.phase === "on" || r.phase === "paused";
  const end = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (live) end.current?.focus({ preventScroll: true }); }, [live]);
  useHotkey(KEYS.record, () => void (live ? finish() : start()));

  if (r.phase === "unsaved") return (
    <section className="dock live" aria-label={t.unsaved}>
      <p role="alert"><strong>{t.unsaved}</strong> {t.unsavedWhy}</p>
      <div className="keys">
        <button onClick={discard}><Trash />{t.discard}</button>
        <button onClick={() => void rescue()}><Download />{t.downloadShort}</button>
        <button className="main" onClick={() => void finish()}><Check />{t.tryAgain}</button>
      </div>
    </section>
  );
  if (live) {
    const deaf = r.phase === "on" && r.levels.length >= 30 && r.levels.slice(-30).every((v) => v < SILENCE);
    return (
      <section className="dock live" aria-label={r.phase === "on" ? t.recording : t.paused}>
        <p className="state"><span className={r.phase === "on" ? "beat" : undefined}>{r.phase !== "on" ? t.paused : deaf ? t.noSound : t.recording}</span><span className="time" role="timer">{clock(r.seconds)}</span></p>
        {r.risk && <p role="alert">{t.noRoom}</p>}
        <Meter levels={r.levels} />
        <div className="keys">
          <button onClick={discard}><Trash />{t.discard}</button>
          {r.phase === "on" ? <button onClick={pauseRecording}><Pause />{t.pause}</button> : <button onClick={resumeRecording}><Play />{t.resume}</button>}
          <button ref={end} className="main" onClick={() => void finish()}><Check />{t.finish}</button>
        </div>
      </section>
    );
  }
  return (
    <section className="dock">
      <button className="main rec" onClick={() => void start()} disabled={r.phase === "starting"} aria-keyshortcuts={aria(KEYS.record)}><Mic />{t.record}</button>
      <button onClick={() => input.current!.click()}><FolderPlus />{t.openFile}</button>
      <input ref={input} type="file" accept="audio/*,video/*,.m4a,.opus,.ogg,.oga,.flac,.mkv" multiple hidden onChange={(e) => { onFiles([...e.target.files!]); e.target.value = ""; }} />
    </section>
  );
}
