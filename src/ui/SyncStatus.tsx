import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { errorText, useI18n } from "../i18n/index.ts";
import { useSignal } from "../lib/signal.ts";
import { notes, user } from "../lib/store.ts";
import { isPending, sync, syncState } from "../lib/sync.ts";

export function useOnline() {
  const [on, set] = useState(navigator.onLine);
  useEffect(() => {
    const f = () => set(navigator.onLine);
    addEventListener("online", f); addEventListener("offline", f);
    return () => { removeEventListener("online", f); removeEventListener("offline", f); };
  }, []);
  return on;
}

export function SyncStatus() {
  const { t } = useI18n(), u = useSignal(user), s = useSignal(syncState), all = useSignal(notes), online = useOnline();
  if (!u) return <p className="sync"><Link to="/signin">{t.signIn}</Link></p>;
  const pending = [...all.values()].filter(isPending).length;
  if (s.error === "unauthorized") return <p className="sync bad">{t.sessionEnded} <Link to="/signin">{t.signIn}</Link></p>;
  if (!online || s.error === "network") return <p className="sync">{t.offline}</p>;
  if (s.error) return <p className="sync bad">{errorText(s.error)}</p>;
  return (
    <p className="sync">
      {s.busy && pending ? t.syncing : pending ? t.pending(pending) : t.synced}
      {!s.busy && <button className="plain" onClick={() => void sync()}>{t.syncNow}</button>}
    </p>
  );
}
