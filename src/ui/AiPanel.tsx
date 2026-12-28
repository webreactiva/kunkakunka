import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { CorrectRequest, CorrectResponse } from "../../shared/api.ts";
import { applyEdits, paragraphText, validEdits, type Edit, type Paragraph } from "../../shared/transcript.ts";
import { errorText, useI18n } from "../i18n/index.ts";
import { call, codeOf } from "../lib/net.ts";
import { kv, type Note } from "../lib/store.ts";
import { configQuery } from "../lib/sync.ts";
import { toast } from "../lib/toast.ts";
import { Dialog } from "./Dialog.tsx";
import { useKind } from "./useKind.ts";

export function AiPanel({ n, onChange, onUndo, onClose }: { n: Note; onChange: (p: Paragraph[]) => void; onUndo: () => void; onClose: () => void }) {
  const { t } = useI18n(), { user: u, open } = useKind(), { data: c } = useQuery(configQuery), [off, setOff] = useState<ReadonlySet<number>>(new Set());
  const { data: glossary } = useQuery({ queryKey: ["glossary"], queryFn: async () => (await kv.get<string>("glossary")) ?? "", networkMode: "always", staleTime: 0 });
  // What was sent: the numbers of the paragraphs refer to it
  const [base] = useState(n.paragraphs!);
  const ask = useMutation({
    networkMode: "always",
    async mutationFn(glossary: string): Promise<Edit[]> {
      await kv.set("glossary", glossary);
      const json: CorrectRequest = { paragraphs: base.map(paragraphText), lang: n.lang, glossary };
      return validEdits(base, (await call<CorrectResponse>("/api/correct", { method: "POST", json })).body.edits);
    },
  });
  const form = useForm({ defaultValues: { glossary: glossary ?? "" }, onSubmit: ({ value }) => ask.mutateAsync(value.glossary).catch(() => {}) });
  const found = ask.data;
  const chosen = found?.filter((_, i) => !off.has(i)) ?? [];
  return (
    <Dialog title={t.aiTitle} onClose={onClose}>
      {!u ? <p>{t.aiNeedsAccount} <Link to="/signin">{open ? t.signIn : t.askAccess}</Link></p>
        : c && !c.ai ? <p>{errorText("ai-off")}</p>
        : !found ? (
          <form onSubmit={(e) => { e.preventDefault(); void form.handleSubmit(); }}>
            <p>{t.aiExplain}</p>
            <form.Field name="glossary" children={(f) => <label>{t.aiGlossary}<textarea rows={3} value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} aria-describedby="ai-hint" /></label>} />
            <p className="hint" id="ai-hint">{t.aiGlossaryHint}</p>
            {ask.isError && <p className="error" role="alert">{errorText(codeOf(ask.error))}</p>}
            <button className="main" disabled={ask.isPending}>{ask.isPending ? t.aiAsking : t.aiAsk}</button>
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
