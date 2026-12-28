import { useForm, useStore } from "@tanstack/react-form";
import { useLayoutEffect, useMemo } from "react";
import { countMatches, finder, replaceAll, type Paragraph } from "../../shared/transcript.ts";
import { useI18n } from "../i18n/index.ts";
import { keepFocus } from "../lib/focus.ts";
import { toast } from "../lib/toast.ts";

export function FindBar({ paragraphs, onChange, onUndo, onClose }: { paragraphs: Paragraph[]; onChange: (p: Paragraph[]) => void; onUndo: () => void; onClose: () => void }) {
  const { t } = useI18n();
  useLayoutEffect(() => () => { requestAnimationFrame(() => keepFocus(document.querySelector("[aria-expanded]"))); }, []);
  const form = useForm({
    defaultValues: { q: "", by: "", wholeWord: true, matchCase: false },
    onSubmit({ value }) {
      if (!re || !n) return;
      onChange(replaceAll(paragraphs, re, value.by));
      toast(t.replaced(n), { label: t.undo, run: onUndo });
    },
  });
  const { q, wholeWord, matchCase } = useStore(form.store, (s) => s.values);
  const re = useMemo(() => finder(q, { wholeWord, matchCase }), [q, wholeWord, matchCase]);
  const n = useMemo(() => (re ? countMatches(paragraphs, re) : 0), [re, paragraphs]);
  return (
    <form className="find" onSubmit={(e) => { e.preventDefault(); void form.handleSubmit(); }} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <form.Field name="q" children={(f) => <label>{t.findWhat}<input autoFocus value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} /></label>} />
      <form.Field name="by" children={(f) => <label>{t.replaceWith}<input value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} /></label>} />
      <form.Field name="wholeWord" children={(f) => <label className="check"><input type="checkbox" checked={f.state.value} onChange={(e) => f.handleChange(e.target.checked)} />{t.wholeWord}</label>} />
      <form.Field name="matchCase" children={(f) => <label className="check"><input type="checkbox" checked={f.state.value} onChange={(e) => f.handleChange(e.target.checked)} />{t.matchCase}</label>} />
      <span role="status">{q.trim() && t.matches(n)}</span>
      <button className="main" disabled={!n}>{t.replaceAll}</button>
    </form>
  );
}
