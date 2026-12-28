import { useSelector } from "@tanstack/react-store";
import { useEffect, useRef, useState } from "react";
import { jobs } from "../engine/jobs.ts";
import { useI18n } from "../i18n/index.ts";
import { recorder } from "../lib/recorder.ts";
import { notes } from "../lib/store.ts";

/** What the screen shows by changing, said to those who do not see it. */
export function Announce() {
  const { t } = useI18n(), [text, setText] = useState("");
  const phase = useSelector(recorder, (r) => r.phase), writing = useSelector(jobs, (all) => [...all].find(([, j]) => j.asr && j.phase !== "error")?.[0] ?? null);
  const was = useRef({ phase, writing });
  useEffect(() => {
    const before = was.current;
    was.current = { phase, writing };
    if (before.phase !== phase) {
      if (phase === "on") setText(t.recording);
      else if (phase === "paused") setText(t.paused);
      else if (phase === "off" && before.phase !== "starting") setText(t.recordingEnded);
    }
    if (writing && writing !== before.writing) setText(t.writing);
    else if (before.writing && !writing && !jobs.get().has(before.writing)) setText(notes.get(before.writing)?.paragraphs?.length ? t.textReady : "");
  }, [phase, writing]);
  return <p className="heard" role="status">{text}</p>;
}
