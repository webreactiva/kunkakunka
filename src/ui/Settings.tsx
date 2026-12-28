import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { removeDownloads } from "../engine/assets.ts";
import { errorText, LOCALES, setLocale, useI18n, type Locale } from "../i18n/index.ts";
import { clearDevice, deleteAccount, pendingCount, signOut } from "../lib/account.ts";
import { codeOf } from "../lib/net.ts";
import { useSignal } from "../lib/signal.ts";
import { user } from "../lib/store.ts";
import { sync } from "../lib/sync.ts";
import { toast } from "../lib/toast.ts";
import { Back } from "./NotePage.tsx";

export function Settings() {
  const { t, locale } = useI18n(), u = useSignal(user), [used, setUsed] = useState<number | null>(null), [busy, setBusy] = useState(false);
  const measure = () => void navigator.storage?.estimate().then((e) => setUsed(e.usage ?? 0));
  useEffect(measure, []);
  const run = async (f: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try { await f(); if (done) toast(done); } catch (e) { toast(errorText(codeOf(e))); }
    setBusy(false); measure();
  };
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
          <p className="hint">{t.signOutNote}</p>
          <div className="row">
            <button disabled={busy} onClick={() => run(async () => {
              await sync();
              const n = pendingCount();
              if (!n || confirm(t.signOutPending(n))) await signOut();
            })}>{t.signOut}</button>
            <button className="danger" disabled={busy} onClick={() => { if (confirm(t.deleteAccountAsk)) void run(deleteAccount, t.accountDeleted); }}>{t.deleteAccount}</button>
          </div>
        </>
      ) : <><p>{t.signInWhy}</p><p><Link className="button" to="/signin">{t.signIn}</Link></p></>}

      <h2>{t.storage}</h2>
      {used !== null && <p>{t.storageUsed((used / 1e6).toLocaleString(locale, { maximumFractionDigits: 0 }))}</p>}
      <div className="row">
        <Link className="button" to="/diagnostics">{t.diagnostics}</Link>
        <button disabled={busy} onClick={() => run(removeDownloads, t.modelRemoved)}>{t.removeModel}</button>
        {!u && <button className="danger" disabled={busy} onClick={() => { if (confirm(t.removeLocalAsk)) void run(clearDevice); }}>{t.removeLocal}</button>}
      </div>
    </section>
  );
}
