import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { errorText, useI18n } from "../i18n/index.ts";
import { requestLink, signInWith } from "../lib/account.ts";
import { codeOf } from "../lib/net.ts";
import { Back } from "./NotePage.tsx";

export function SignIn({ token }: { token?: string }) {
  const { t } = useI18n(), navigate = useNavigate();
  const [email, setEmail] = useState(""), [link, setLink] = useState(""), [sent, setSent] = useState(""), [busy, setBusy] = useState(!!token), [error, setError] = useState("");
  const used = useRef(false);

  const enter = async (l: string) => {
    setBusy(true); setError("");
    try { await signInWith(l); void navigate({ to: "/", replace: true }); }
    catch (e) { setError(codeOf(e) === "network" ? errorText("network") : t.badLink); setBusy(false); void navigate({ to: "/signin", replace: true }); }
  };
  useEffect(() => { if (token && !used.current) { used.current = true; void enter(token); } }, [token]);

  if (token && busy) return <section className="page"><p role="status">{t.signingIn}</p></section>;
  return (
    <section className="page">
      <Back />
      <h1>{t.signIn}</h1>
      <p>{t.signInWhy}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError("");
        try { await requestLink(email); setSent(email); } catch (x) { setError(errorText(codeOf(x))); }
        setBusy(false);
      }}>
        <label>{t.email}<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <button className="main" disabled={busy}>{t.sendLink}</button>
      </form>
      {sent && (
        <>
          <p role="status">{t.linkSent(sent)}</p>
          <form onSubmit={(e) => { e.preventDefault(); void enter(link); }}>
            <p className="hint">{t.pasteLink}</p>
            <label>{t.pasteLabel}<input required value={link} onChange={(e) => setLink(e.target.value)} autoComplete="off" /></label>
            <button disabled={busy}>{t.enter}</button>
          </form>
        </>
      )}
    </section>
  );
}
