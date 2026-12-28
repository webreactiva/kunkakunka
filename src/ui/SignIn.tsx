import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Mail } from "pixelarticons/react";
import { useEffect, useRef } from "react";
import { errorText, useI18n } from "../i18n/index.ts";
import { askAccess, signInWith } from "../lib/account.ts";
import { codeOf } from "../lib/net.ts";
import { useKind } from "./useKind.ts";
import { Back } from "./NotePage.tsx";

export function SignIn({ token }: { token?: string }) {
  const { t } = useI18n(), navigate = useNavigate(), { mode, open } = useKind(), beta = mode === "demo" && !open, used = useRef(false);
  const enter = useMutation({
    mutationFn: signInWith, networkMode: "always",
    // The app is already open while the notes come: whoever has gone somewhere stays there
    onSuccess: () => { if (location.pathname === "/signin") void navigate({ to: "/", replace: true }); },
    onError: () => navigate({ to: "/signin", replace: true }),
  });
  const ask = useMutation({ mutationFn: askAccess, networkMode: "always" });
  const email = useForm({ defaultValues: { email: "", message: "" }, onSubmit: ({ value }) => ask.mutateAsync(value).catch(() => {}) });
  const paste = useForm({ defaultValues: { link: "" }, onSubmit: ({ value }) => enter.mutateAsync(value.link).catch(() => {}) });
  useEffect(() => { if (token && !used.current) { used.current = true; enter.mutate(token); } }, [token]);

  if (token && !enter.isError) return <section className="page"><p role="status">{t.signingIn}</p></section>;
  const error = ask.isError ? errorText(codeOf(ask.error)) : enter.isError ? (["network", "slow-down"].includes(codeOf(enter.error)) ? errorText(codeOf(enter.error)) : t.badLink) : "";
  return (
    <section className="page">
      {mode !== "private" && <Back />}
      <h1>{beta ? t.accessTitle : t.signIn}</h1>
      <p>{beta ? t.accessWhy : open ? t.openWhy : t.privateWhy}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); enter.reset(); void email.handleSubmit(); }}>
        <email.Field name="email" children={(f) => <label>{t.email}<input type="email" required maxLength={200} autoComplete="email" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} /></label>} />
        {beta && <email.Field name="message" children={(f) => <label>{t.accessMessage}<textarea rows={3} maxLength={1000} value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} /></label>} />}
        <button className="main" disabled={ask.isPending}><Mail />{beta ? t.sendRequest : t.sendLink}</button>
        <p className="hint">{beta ? t.accessPrivacy : t.linkPrivacy}</p>
      </form>
      {ask.isSuccess && (
        <>
          <p role="status">{(beta ? t.linkSent : open ? t.linkSentOpen : t.linkSentPrivate)(ask.variables.email)}</p>
          <form onSubmit={(e) => { e.preventDefault(); void paste.handleSubmit(); }}>
            <p className="hint">{t.pasteLink}</p>
            <paste.Field name="link" children={(f) => <label>{t.pasteLabel}<input required value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} autoComplete="off" /></label>} />
            <button disabled={enter.isPending}>{t.enter}</button>
          </form>
        </>
      )}
    </section>
  );
}
