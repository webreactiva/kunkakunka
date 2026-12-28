import { PenSquare } from "pixelarticons/react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { paragraphText, realign, type Paragraph } from "../../shared/transcript.ts";
import { useI18n } from "../i18n/index.ts";
import { clock } from "../lib/format.ts";

interface Props { paragraphs: Paragraph[]; lang: string | null; now: number; onPlay: (s: number) => void; onChange: (p: Paragraph[]) => void }

export function Transcript({ paragraphs, lang, now, onPlay, onChange }: Props) {
  const all = useRef(paragraphs);
  all.current = paragraphs;
  const save = useCallback((i: number, text: string) => {
    const old = all.current[i];
    if (text.trim() === paragraphText(old)) return;
    // Shift+Enter leaves a line break: the paragraph is cut there
    const words = realign(old, text), parts: Paragraph[] = [];
    let at = 0;
    for (const line of text.split(/\n+/)) {
      const n = line.split(/\s+/).filter(Boolean).length;
      if (n) parts.push(words.slice(at, (at += n)));
    }
    onChange([...all.current.slice(0, i), ...parts, ...all.current.slice(i + 1)]);
  }, [onChange]);

  // The paragraph being heard, and only it, is told the time
  let current = -1;
  if (now >= 0) for (let i = 0; i < paragraphs.length && paragraphs[i][0][1] <= now; i++) current = i;
  return (
    <div className="transcript" lang={lang ?? undefined}>
      {paragraphs.map((p, i) => <Block key={i} i={i} p={p} word={i === current ? wordAt(p, now) : -1} onPlay={onPlay} onSave={save} />)}
    </div>
  );
}
const wordAt = (p: Paragraph, s: number) => { let k = -1; for (let i = 0; i < p.length && p[i][1] <= s; i++) k = i; return k; };

const Block = memo(function Block({ i, p, word, onPlay, onSave }: { i: number; p: Paragraph; word: number; onPlay: (s: number) => void; onSave: (i: number, text: string) => void }) {
  const { t } = useI18n(), [editing, setEditing] = useState(false), [cursor, setCursor] = useState(0), box = useRef<HTMLDivElement>(null);
  const back = useRef(false);
  useEffect(() => { if (!editing && back.current) { back.current = false; box.current?.querySelector<HTMLElement>("p")?.focus(); } }, [editing]);

  if (editing) return <Editor p={p} onDone={(text, focus) => { back.current = focus; setEditing(false); if (text !== null) onSave(i, text); }} />;
  return (
    <div className="block" ref={box}>
      <button className="stamp" onClick={() => onPlay(p[0][1])} aria-label={`${t.play} ${clock(p[0][1])}`}>{clock(p[0][1])}</button>
      <p tabIndex={0}
        onClick={(e) => { const k = (e.target as HTMLElement).dataset.k; if (k && !getSelection()?.toString()) { setCursor(+k); onPlay(p[+k][1]); } }}
        onDoubleClick={() => { getSelection()?.removeAllRanges(); setEditing(true); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); setEditing(true); }
          else if (e.key === " ") { e.preventDefault(); onPlay(p[Math.min(cursor, p.length - 1)][1]); }
          else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); setCursor((c) => Math.min(p.length - 1, Math.max(0, c + (e.key === "ArrowRight" ? 1 : -1)))); }
        }}>
        {p.map((w, k) => <span key={k}><span data-k={k} className={k === word ? "now" : k === cursor ? "cur" : undefined}>{w[0]}</span> </span>)}
      </p>
      <button className="edit" onClick={() => setEditing(true)}><PenSquare />{t.editParagraph}</button>
    </div>
  );
});

function Editor({ p, onDone }: { p: Paragraph; onDone: (text: string | null, focus: boolean) => void }) {
  const { t } = useI18n(), ref = useRef<HTMLTextAreaElement>(null), done = useRef(false);
  const end = (text: string | null, focus: boolean) => { if (!done.current) { done.current = true; onDone(text, focus); } };
  const fit = () => { const e = ref.current!; e.style.height = "auto"; e.style.height = `${e.scrollHeight + 2}px`; };
  useEffect(() => { fit(); ref.current!.focus(); }, []);
  return (
    <div className="block editing">
      <textarea ref={ref} defaultValue={paragraphText(p)} aria-label={t.editing} aria-describedby="edit-keys" rows={1} onInput={fit}
        onBlur={(e) => { if (!e.currentTarget.parentElement!.contains(e.relatedTarget)) end(e.target.value, false); }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") { e.stopPropagation(); end(null, true); }
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); end(e.currentTarget.value, true); }
        }} />
      <div className="row" onPointerDown={(e) => { if ((e.target as Element).closest("button")) e.preventDefault(); /* keeps the focus: leaving the box would save */ }}>
        <button className="main" onClick={() => end(ref.current!.value, true)}>{t.save}</button>
        <button onClick={() => end(null, true)}>{t.cancel}</button>
        <p className="hint" id="edit-keys">{t.editKeys}</p>
      </div>
    </div>
  );
}
