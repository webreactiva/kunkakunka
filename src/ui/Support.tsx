import { useSelector } from "@tanstack/react-store";
import { Share, Star } from "pixelarticons/react";
import { messages, useI18n } from "../i18n/index.ts";
import { share, thanking } from "../lib/thanks.ts";
import { toast } from "../lib/toast.ts";
import { Dialog } from "./Dialog.tsx";

/** The two ways to help. */
export function Support({ main, onDone }: { main?: boolean; onDone?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="row">
      <a className={`button${main ? " main" : ""}`} href={__REPO_URL__} target="_blank" rel="noreferrer" onClick={onDone}><Star />{t.star}</a>
      <button onClick={() => void share(t.tagline).then((sent) => { if (!sent) toast(messages().linkCopied); onDone?.(); })}><Share />{t.share}</button>
    </div>
  );
}
export function Thanks() {
  const { t } = useI18n(), on = useSelector(thanking), close = () => thanking.set(false);
  return on && <Dialog title={t.thanksTitle} onClose={close}><p>{t.thanksWhy}</p><Support main onDone={close} /></Dialog>;
}
