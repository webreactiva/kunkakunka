import { useHotkey, useFormatForAria } from "@tanstack/react-hotkeys";
import { useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { Check, FolderPlus, Mic, Pause, Play, Trash } from "pixelarticons/react";
import { useRef } from "react";
import { processNew } from "../engine/jobs.ts";
import { endLive, startLive } from "../engine/live.ts";
import { errorText, messages, useI18n } from "../i18n/index.ts";
import { demo, maxSeconds } from "../lib/demo.ts";
import { clock } from "../lib/format.ts";
import { KEYS } from "../lib/keys.ts";
import { BARS, pauseRecording, recorder, resumeRecording, startRecording, stopRecording } from "../lib/recorder.ts";
import { toast } from "../lib/toast.ts";
import { Wave } from "./Wave.tsx";

/** Recording, always within reach of the thumb. */
export function Dock({ onFiles }: { onFiles: (f: Iterable<File>) => void }) {
  const { t } = useI18n(), r = useSelector(recorder), navigate = useNavigate(), input = useRef<HTMLInputElement>(null), aria = useFormatForAria();

  const finish = async () => {
    const draft = endLive();
    try {
      const id = await stopRecording(true);
      if (!id) return;
      void navigate({ to: "/n/$id", params: { id } });
      await processNew(id, draft);
    } catch (e) { console.error(e); toast(errorText("storage")); }
  };
  const cut = () => {
    if (maxSeconds() && recorder.get().seconds > maxSeconds() - 2) toast(messages().demoCut(demo.get().minutes));
    void finish();
  };
  const start = async () => recorder.get().phase === "off" && startRecording(cut, maxSeconds(), startLive()).catch((e: Error) => { endLive(); toast(e.message === "micMissing" ? messages().micMissing : messages().micDenied); });
  const live = r.phase === "on" || r.phase === "paused";
  useHotkey(KEYS.record, () => void (live ? finish() : start()));

  if (live) {
    const levels = [...Array<number>(BARS - r.levels.length).fill(0), ...r.levels];
    return (
      <section className="dock live" aria-label={r.phase === "on" ? t.recording : t.paused}>
        <p className="state"><span>{r.phase === "on" ? t.recording : t.paused}</span><span className="time" role="timer">{clock(r.seconds)}</span></p>
        <Wave peaks={levels} cols={BARS} rows={14} />
        <div className="keys">
          <button onClick={() => { if (confirm(t.discardAsk)) { endLive(); void stopRecording(false); } }}><Trash />{t.discard}</button>
          {r.phase === "on" ? <button onClick={pauseRecording}><Pause />{t.pause}</button> : <button onClick={resumeRecording}><Play />{t.resume}</button>}
          <button className="main" onClick={() => void finish()}><Check />{t.finish}</button>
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
