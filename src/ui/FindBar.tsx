import { useMemo, useState } from "react";
import { countMatches, finder, replaceAll, type Paragraph } from "../../shared/transcript.ts";
import { useI18n } from "../i18n/index.ts";
import { toast } from "../lib/toast.ts";

export function FindBar({ paragraphs, onChange, onUndo, onClose }: { paragraphs: Paragraph[]; onChange: (p: Paragraph[]) => void; onUndo: () => void; onClose: () => void }) {
  const { t } = useI18n(), [q, setQ] = useState(""), [by, setBy] = useState(""), [wholeWord, setWhole] = useState(true), [matchCase, setCase] = useState(false);
  const re = useMemo(() => finder(q, { wholeWord, matchCase }), [q, wholeWord, matchCase]);
  const n = useMemo(() => (re ? countMatches(paragraphs, re) : 0), [re, paragraphs]);
  return (
    <form className="find" onSubmit={(e) => {
      e.preventDefault();
      if (!re || !n) return;
      onChange(replaceAll(paragraphs, re, by));
      toast(t.replaced(n), { label: t.undo, run: onUndo });
    }} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <label>{t.findWhat}<input autoFocus value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <label>{t.replaceWith}<input value={by} onChange={(e) => setBy(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={wholeWord} onChange={(e) => setWhole(e.target.checked)} />{t.wholeWord}</label>
      <label className="check"><input type="checkbox" checked={matchCase} onChange={(e) => setCase(e.target.checked)} />{t.matchCase}</label>
      <span role="status">{q.trim() && t.matches(n)}</span>
      <button className="main" disabled={!n}>{t.replaceAll}</button>
    </form>
  );
}
