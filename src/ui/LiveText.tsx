import { useSelector } from "@tanstack/react-store";
import { useLayoutEffect, useRef } from "react";
import { paragraphText } from "../../shared/transcript.ts";
import { live } from "../engine/live.ts";
import { useI18n } from "../i18n/index.ts";

/** The text while recording. Not announced: a screen reader would talk over the recording. */
export function LiveText() {
  const { t } = useI18n(), s = useSelector(live), box = useRef<HTMLElement>(null), follow = useRef(true);
  // It follows the end, unless someone has gone up to read
  useLayoutEffect(() => { const b = box.current; if (b && follow.current) b.scrollTop = b.scrollHeight; }, [s]);
  if (s.phase === "off") return null;
  const last = s.paragraphs.length - 1;
  return (
    <section className="live-text" ref={box} aria-label={t.liveText} tabIndex={0} onScroll={(e) => { const b = e.currentTarget; follow.current = b.scrollHeight - b.scrollTop - b.clientHeight < 40; }}>
      {s.paragraphs.map((p, i) => <p key={i}>{paragraphText(p)}{i === last && s.open && <span className="open"> {s.open}</span>}</p>)}
      {last < 0 && <p className="open">{s.open || (s.phase === "slow" ? "" : s.phase === "on" ? t.liveListening : t.liveStarting)}</p>}
      {s.phase === "slow" && <p>{t.liveSlow}</p>}
    </section>
  );
}
