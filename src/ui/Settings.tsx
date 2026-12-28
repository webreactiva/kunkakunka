import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { liveWanted, wantLive } from "../engine/live.ts";
import { chooseModel, deleteModel, downloading, modelMB, speechModel } from "../engine/model.ts";
import { models } from "../engine/models.ts";
import { errorText, langName, LOCALES, setLocale, useI18n, type Locale } from "../i18n/index.ts";
import { clearDevice, deleteAccount, pendingCount, signOut } from "../lib/account.ts";
import { codeOf } from "../lib/net.ts";
import { useSelector } from "@tanstack/react-store";
import { configQuery, sync } from "../lib/sync.ts";
import { toast } from "../lib/toast.ts";
import { InstallApp } from "./Install.tsx";
import { GetModel, useModel } from "./Model.tsx";
import { useKind } from "./useKind.ts";
import { Back } from "./NotePage.tsx";

export function Settings() {
  const { t, locale } = useI18n(), { mode, open, user: u } = useKind(), have = useModel(), text = useSelector(liveWanted), { data: config } = useQuery(configQuery);
  const model = useSelector(speechModel), getting = useSelector(downloading) !== null, choices = models();
  const space = useQuery({ queryKey: ["space"], queryFn: async () => (await navigator.storage?.estimate())?.usage ?? 0, networkMode: "always", staleTime: 0 });
  const act = useMutation({
    networkMode: "always",
    mutationFn: ({ f }: { f: () => Promise<unknown>; done?: string }) => f(),
    onSuccess: (_, { done }) => { if (done) toast(done); },
    onError: (e) => toast(errorText(codeOf(e))),
    onSettled: () => space.refetch(),
  });
  const run = (f: () => Promise<unknown>, done?: string) => act.mutate({ f, done }), busy = act.isPending, used = space.data;
  return (
    <section className="page">
      <Back />
      <h1>{t.settings}</h1>
      <label>{t.language}
        <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
          {Object.entries(LOCALES).map(([k, l]) => <option key={k} value={k} lang={k}>{l.name}</option>)}
        </select>
      </label>

      <h2>{t.speechModel}</h2>
      {choices.length > 1 && (
        <label>{t.chooseModel}
          <select value={model.id} disabled={getting} onChange={(e) => chooseModel(e.target.value)}>
            {choices.map((m) => <option key={m.id} value={m.id}>{t.modelOption(m.name, m.langs.map((l) => langName(l, locale)), modelMB(m))}</option>)}
          </select>
        </label>
      )}
      {have ? <p>{t.modelHere}</p> : <GetModel />}
      {model.live
        ? <label className="check"><input type="checkbox" checked={text} onChange={(e) => wantLive(e.target.checked)} /><span>{t.liveWanted}<br /><span className="hint">{t.liveWhy}</span></span></label>
        : <p className="hint">{t.liveNot}</p>}
      {have && <button disabled={busy} onClick={() => run(deleteModel, t.modelRemoved)}>{t.removeModel}</button>}

      <InstallApp title />

      {mode === "local" ? <><h2>{t.account}</h2><p>{t.localWhy}</p></> : u ? (
        <>
          <h2>{t.account}</h2>
          <p>{t.signedInAs(u.email)}</p>
          {config?.admin && <p><Link className="button" to="/admin">{t.adminTitle}</Link></p>}
          <p className="hint">{t.signOutNote}</p>
          <div className="row">
            <button disabled={busy} onClick={() => run(async () => {
              await sync().catch(() => {}); // what could not be saved is counted next
              const n = pendingCount();
              if (!n || confirm(t.signOutPending(n))) await signOut();
            })}>{t.signOut}</button>
            <button className="danger" disabled={busy} onClick={() => { if (confirm(t.deleteAccountAsk)) void run(deleteAccount, t.accountDeleted); }}>{t.deleteAccount}</button>
          </div>
        </>
      ) : <><h2>{t.account}</h2><p>{open ? t.openWhy : t.accessWhy}</p><p><Link className="button" to="/signin">{open ? t.signIn : t.askAccess}</Link></p></>}

      <h2>{t.storage}</h2>
      {used !== undefined && <p>{t.storageUsed((used / 1e6).toLocaleString(locale, { maximumFractionDigits: 0 }))}</p>}
      <div className="row">
        <Link className="button" to="/diagnostics">{t.diagnostics}</Link>
      </div>
      {!u && <button className="danger" disabled={busy} onClick={() => { if (confirm(t.removeLocalAsk)) void run(clearDevice); }}>{t.removeLocal}</button>}
    </section>
  );
}
