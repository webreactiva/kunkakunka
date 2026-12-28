import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Person, People } from "../../shared/api.ts";
import { errorText, LOCALES, useI18n, type Locale } from "../i18n/index.ts";
import { day } from "../lib/format.ts";
import { call, codeOf } from "../lib/net.ts";
import { client } from "../lib/query.ts";
import { toast } from "../lib/toast.ts";
import { useKind } from "./useKind.ts";
import { Back } from "./NotePage.tsx";

interface Order { email: string; do: "invite" | "close" | "forget"; locale?: Locale }
const KEY = ["admin"];

/** The closed beta: who asks, who is in. The way in is always an email. */
export function Admin() {
  const { t, locale } = useI18n(), { mode, open } = useKind(), list = useQuery({ queryKey: KEY, queryFn: async () => (await call<People>("/api/admin")).body, staleTime: 0 });
  const act = useMutation({
    networkMode: "always",
    mutationFn: async (json: Order) => (await call<People>("/api/admin", { method: "PUT", json })).body,
    onSuccess: (r, o) => { client.setQueryData(KEY, r); if (o.do === "invite") toast(t.linkSentTo(o.email)); },
    onError: (e) => { toast(errorText(codeOf(e))); void list.refetch(); },
  });
  const form = useForm({ defaultValues: { email: "", locale }, onSubmit: async ({ value, formApi }) => { await act.mutateAsync({ ...value, do: "invite" }); formApi.reset(); } });
  const run = (email: string, what: Order["do"]) => act.mutate({ email, do: what }), busy = act.isPending;

  const group = (title: string, status: Person["status"], none: string | null, buttons: (p: Person) => React.ReactNode) => {
    const some = list.data!.people.filter((p) => p.status === status);
    if (!some.length && !none) return null;
    return (
      <section aria-label={title}>
        <h2>{title}</h2>
        {!some.length && <p>{none}</p>}
        <ul className="people">
          {some.map((p) => (
            <li key={p.email}>
              <p><strong>{p.email}</strong> <span className="hint">{day(p.createdAt, locale)}{status === "in" && !p.entered && `. ${t.notEntered}`}</span></p>
              {p.message && <p className="said">{p.message}</p>}
              <div className="row">{buttons(p)}</div>
            </li>
          ))}
        </ul>
      </section>
    );
  };
  return (
    <section className="page">
      <Back />
      <h1>{t.adminTitle}</h1>
      {list.isError ? <p className="error" role="alert">{errorText(codeOf(list.error))}</p> : !list.data ? null : (
        <>
          {!list.data.mail && <p className="notice plain">{t.noMail}</p>}
          <form onSubmit={(e) => { e.preventDefault(); void form.handleSubmit().catch(() => {}); }}>
            <form.Field name="email" children={(f) => <label>{t.email}<input type="email" required autoComplete="off" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} /></label>} />
            <form.Field name="locale" children={(f) => (
              <label>{t.mailLanguage}<select value={f.state.value} onChange={(e) => f.handleChange(e.target.value as Locale)}>{Object.entries(LOCALES).map(([k, l]) => <option key={k} value={k}>{l.name}</option>)}</select></label>
            )} />
            <button className="main" disabled={busy}>{t.giveAccess}</button>
          </form>
          {group(t.asked, "asked", mode === "demo" && !open ? t.nobodyAsked : null, (p) => <>
            <button disabled={busy} onClick={() => run(p.email, "invite")}>{t.giveAccess}</button>
            <button disabled={busy} className="danger" onClick={() => run(p.email, "forget")}>{t.deleteRequest}</button>
          </>)}
          {group(t.withAccess, "in", t.nobodyIn, (p) => <>
            <button disabled={busy} onClick={() => run(p.email, "invite")}>{t.sendAnotherLink}</button>
            <button disabled={busy} className="danger" onClick={() => { if (confirm(t.closeAccessAsk(p.email))) run(p.email, "close"); }}>{t.closeAccess}</button>
          </>)}
          {group(t.closed, "out", null, (p) => <>
            <button disabled={busy} onClick={() => run(p.email, "invite")}>{t.giveAccess}</button>
            <button disabled={busy} className="danger" onClick={() => run(p.email, "forget")}>{t.deleteRequest}</button>
          </>)}
        </>
      )}
    </section>
  );
}
