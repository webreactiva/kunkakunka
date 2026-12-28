import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { removeDownloads } from "../engine/assets.ts";
import { errorText, LOCALES, setLocale, useI18n, type Locale } from "../i18n/index.ts";
import { clearDevice, deleteAccount, pendingCount, signOut } from "../lib/account.ts";
import { codeOf } from "../lib/net.ts";
import { useSelector } from "@tanstack/react-store";
import { user } from "../lib/store.ts";
import { configQuery, sync } from "../lib/sync.ts";
import { toast } from "../lib/toast.ts";
import { Back } from "./NotePage.tsx";

export function Settings() {
  const { t, locale } = useI18n(), u = useSelector(user), { data: config } = useQuery(configQuery);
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

      <h2>{t.account}</h2>
      {u ? (
        <>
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
      ) : <><p>{t.accessWhy}</p><p><Link className="button" to="/signin">{t.askAccess}</Link></p></>}

      <h2>{t.storage}</h2>
      {used !== undefined && <p>{t.storageUsed((used / 1e6).toLocaleString(locale, { maximumFractionDigits: 0 }))}</p>}
      <div className="row">
        <Link className="button" to="/diagnostics">{t.diagnostics}</Link>
        <button disabled={busy} onClick={() => run(removeDownloads, t.modelRemoved)}>{t.removeModel}</button>
      </div>
      {!u && <button className="danger" disabled={busy} onClick={() => { if (confirm(t.removeLocalAsk)) void run(clearDevice); }}>{t.removeLocal}</button>}
    </section>
  );
}
