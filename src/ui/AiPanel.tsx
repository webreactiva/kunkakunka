import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { CorrectRequest, CorrectResponse } from "../../shared/api.ts";
import { applyEdits, paragraphText, validEdits, type Edit, type Paragraph } from "../../shared/transcript.ts";
import { errorText, useI18n } from "../i18n/index.ts";
import { call, codeOf } from "../lib/net.ts";
import { useSignal } from "../lib/signal.ts";
import { kv, user, type Note } from "../lib/store.ts";
import { config } from "../lib/sync.ts";
import { toast } from "../lib/toast.ts";
import { Dialog } from "./Dialog.tsx";

export function AiPanel({ n, onChange, onUndo, onClose }: { n: Note; onChange: (p: Paragraph[]) => void; onUndo: () => void; onClose: () => void }) {
  const { t } = useI18n(), u = useSignal(user), c = useSignal(config);
  const [glossary, setGlossary] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [found, setFound] = useState<Edit[] | null>(null), [off, setOff] = useState<ReadonlySet<number>>(new Set());
  useEffect(() => { void kv.get<string>("glossary").then((g) => g && setGlossary(g)); }, []);
  // What was sent: the numbers of the paragraphs refer to it
  const [base] = useState(n.paragraphs!);

  const ask = async () => {
    setBusy(true); setError("");
    try {
      await kv.set("glossary", glossary);
      const json: CorrectRequest = { paragraphs: base.map(paragraphText), lang: n.lang, glossary };
      const { body } = await call<CorrectResponse>("/api/correct", { method: "POST", json });
      setFound(validEdits(base, body.edits)); setOff(new Set());
    } catch (e) { setError(errorText(codeOf(e))); }
    setBusy(false);
  };
  const chosen = found?.filter((_, i) => !off.has(i)) ?? [];
  return (
    <Dialog title={t.aiTitle} onClose={onClose}>
      {!u ? <p>{t.aiNeedsAccount} <Link to="/signin">{t.signIn}</Link></p>
        : c && !c.ai ? <p>{errorText("ai-off")}</p>
        : !found ? (
          <form onSubmit={(e) => { e.preventDefault(); void ask(); }}>
            <p>{t.aiExplain}</p>
            <label>{t.aiGlossary}<textarea rows={3} value={glossary} onChange={(e) => setGlossary(e.target.value)} aria-describedby="ai-hint" /></label>
            <p className="hint" id="ai-hint">{t.aiGlossaryHint}</p>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="main" disabled={busy}>{busy ? t.aiAsking : t.aiAsk}</button>
          </form>
        ) : !found.length ? <p role="status">{t.aiNone}</p> : (
          <form onSubmit={(e) => {
            e.preventDefault();
            onChange(applyEdits(base, chosen)); onClose();
            toast(t.replaced(chosen.length), { label: t.undo, run: onUndo });
          }}>
            <p role="status">{t.aiFound(found.length)}</p>
            <ul className="edits">
              {found.map((e, i) => (
                <li key={i}><label className="check">
                  <input type="checkbox" checked={!off.has(i)} onChange={() => { const s = new Set(off); if (!s.delete(i)) s.add(i); setOff(s); }} />
                  <span><del>{e.from}</del> <ins>{e.to}</ins><small>{context(base[e.p], e.from)}</small></span>
                </label></li>
              ))}
            </ul>
            <button className="main" disabled={!chosen.length}>{t.aiApply(chosen.length)}</button>
          </form>
        )}
    </Dialog>
  );
}
function context(p: Paragraph, from: string) {
  const s = paragraphText(p), i = s.indexOf(from);
  return `${i > 40 ? "…" : ""}${s.slice(Math.max(0, i - 40), i + from.length + 40)}${i + from.length + 40 < s.length ? "…" : ""}`;
}
