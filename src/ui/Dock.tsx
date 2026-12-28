import { useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { processNew } from "../engine/jobs.ts";
import { errorText, messages, useI18n } from "../i18n/index.ts";
import { clock } from "../lib/format.ts";
import { pauseRecording, recorder, resumeRecording, startRecording, stopRecording } from "../lib/recorder.ts";
import { useSignal } from "../lib/signal.ts";
import { toast } from "../lib/toast.ts";

/** Recording, always within reach of the thumb. */
export function Dock({ onFiles }: { onFiles: (f: Iterable<File>) => void }) {
  const { t } = useI18n(), r = useSignal(recorder), navigate = useNavigate(), input = useRef<HTMLInputElement>(null);

  const finish = async () => {
    try {
      const id = await stopRecording(true);
      if (!id) return;
      void navigate({ to: "/n/$id", params: { id } });
      await processNew(id);
    } catch (e) { console.error(e); toast(errorText("storage")); }
  };
  const start = () => startRecording(finish).catch((e: Error) => toast(e.message === "micMissing" ? messages().micMissing : messages().micDenied));

  if (r.phase === "on" || r.phase === "paused") {
    return (
      <section className="dock live" aria-label={r.phase === "on" ? t.recording : t.paused}>
        <p className="clock"><span>{r.phase === "on" ? t.recording : t.paused}</span> <b role="timer">{clock(r.seconds)}</b></p>
        <div className="levels" aria-hidden="true">{r.levels.map((l, i) => <i key={i} style={{ height: `${Math.max(4, l)}%` }} />)}</div>
        <div className="row">
          <button onClick={() => { if (confirm(t.discardAsk)) void stopRecording(false); }}>{t.discard}</button>
          {r.phase === "on" ? <button onClick={pauseRecording}>{t.pause}</button> : <button onClick={resumeRecording}>{t.resume}</button>}
          <button className="main" onClick={() => void finish()}>{t.finish}</button>
        </div>
      </section>
    );
  }
  return (
    <section className="dock">
      <button className="rec" onClick={() => void start()} disabled={r.phase === "starting"}><i aria-hidden="true" />{t.record}</button>
      <button onClick={() => input.current!.click()}>{t.openFile}</button>
      <input ref={input} type="file" accept="audio/*,video/*,.m4a,.opus,.ogg,.oga,.flac,.mkv" multiple hidden onChange={(e) => { onFiles([...e.target.files!]); e.target.value = ""; }} />
    </section>
  );
}
