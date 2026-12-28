import { useLiveQuery } from "@tanstack/react-db";
import { useMutation } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { errorText, useI18n } from "../i18n/index.ts";
import { signOut, sure, unsure } from "../lib/account.ts";
import { codeOf } from "../lib/net.ts";
import { notes, user } from "../lib/store.ts";
import { toast } from "../lib/toast.ts";
import { Dialog } from "./Dialog.tsx";

/** After coming in with a link that nobody asked for in this browser. */
export function WhoseLink() {
  const { t } = useI18n(), u = useSelector(user), ask = useSelector(unsure), { data } = useLiveQuery(notes);
  const out = useMutation({ mutationFn: signOut, networkMode: "always", onError: (e) => toast(errorText(codeOf(e))) });
  if (!ask || !u) return null;
  const mine = data.filter((n) => n.owner === null && !n.deleted).length;
  return (
    <Dialog title={t.whoTitle} onClose={() => void sure(false)}>
      <p>{t.whoAs} <strong>{u.email}</strong></p>
      <p>{t.whoWhy}</p>
      {mine > 0 && <p>{t.whoNotes(mine)}</p>}
      <div className="row">
        <button className="main" onClick={() => void sure(true)}>{mine ? t.whoJoin : t.whoYes}</button>
        {mine > 0 && <button onClick={() => void sure(false)}>{t.whoKeep}</button>}
        <button disabled={out.isPending} onClick={() => out.mutate()}>{t.whoNo}</button>
      </div>
    </Dialog>
  );
}
