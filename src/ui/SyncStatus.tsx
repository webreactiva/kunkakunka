import { useLiveQuery } from "@tanstack/react-db";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { Check, Cloud, Login, Refresh, WarningDiamond, Wifi } from "pixelarticons/react";
import type { ReactNode } from "react";
import { errorText, useI18n } from "../i18n/index.ts";
import { demo } from "../lib/demo.ts";
import { codeOf } from "../lib/net.ts";
import { notes } from "../lib/store.ts";
import { useKind } from "./useKind.ts";
import { isPending, syncQuery } from "../lib/sync.ts";

export function SyncStatus() {
  const { t } = useI18n(), { mode, open, user: u } = useKind(), local = mode === "local", d = useSelector(demo), s = useQuery(syncQuery(u)), { data } = useLiveQuery(notes);
  const line = (icon: ReactNode, text: ReactNode, bad = false) => <p className={bad ? "sync bad" : "sync"}>{icon}<span>{text}</span></p>;
  if (!u) return <p className="sync"><Login /><span>{d.perDay > 0 && <>{t.demoLeft(d.left, d.perDay)} </>}<Link to="/signin">{open ? t.signIn : t.askAccess}</Link></span></p>;
  const pending = data.filter(isPending).length, error = s.error && codeOf(s.error);
  if (error === "unauthorized") return line(<WarningDiamond />, <>{t.sessionEnded} <Link to="/signin">{t.signIn}</Link></>, true);
  if (s.isPaused || error === "network") return line(<Wifi />, t.offline);
  if (error) return line(<WarningDiamond />, errorText(error), true);
  return (
    <p className="sync">
      {pending ? <Cloud /> : <Check />}
      <span>{s.isFetching && pending ? t.syncing : pending ? (local ? t.pendingLocal : t.pending)(pending) : local ? t.syncedLocal : t.synced}</span>
      <button aria-label={t.syncNow} title={t.syncNow} onClick={() => void s.refetch()}><Refresh /></button>
    </p>
  );
}
