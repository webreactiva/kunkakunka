import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { Dialog } from "./Dialog.tsx";
import { useI18n } from "../i18n/index.ts";
import { askInstall, install } from "../lib/install.ts";

/** Nothing if it is already installed, or if this browser cannot. */
export function InstallApp({ title }: { title?: boolean }) {
  const { t } = useI18n(), how = useSelector(install), [steps, setSteps] = useState(false);
  if (!how) return null;
  return (
    <>
      {title && <><h2>{t.installTitle}</h2><p>{t.installWhy}</p></>}
      <button className="fit" onClick={() => (how === "ask" ? void askInstall() : setSteps(true))}>{title ? t.install : t.installTitle}</button>
      {steps && <Dialog title={t.installTitle} onClose={() => setSteps(false)}><p>{how === "ios" ? t.installIos : t.installMac}</p></Dialog>}
    </>
  );
}
