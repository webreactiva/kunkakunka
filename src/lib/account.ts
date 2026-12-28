import { createAuthClient } from "better-auth/client";
import { magicLinkClient } from "better-auth/client/plugins";
import { locale } from "../i18n/index.ts";
import { kind } from "./mode.ts";
import { call, codeOf, NetError } from "./net.ts";
import { forget, kv, notes, user } from "./store.ts";
import { client as queries } from "./query.ts";
import { createAtom } from "@tanstack/react-store";
import { adopt, isPending } from "./sync.ts";

const client = createAuthClient({ plugins: [magicLinkClient()] });
type Result = { error: { status: number; code?: string } | null };
const check = <T extends Result>(r: T): T => {
  if (r.error) throw new NetError(r.error.status === 0 ? "network" : r.error.status === 401 ? "unauthorized" : r.error.status === 429 ? "slow-down" : "server");
  return r;
};
const guard = async <T,>(p: Promise<T>) => { try { return await p; } catch (e) { throw e instanceof NetError ? e : new NetError("network"); } };

/** Asks for access. With access already, what comes back by email is a link. */
export async function askAccess(json: { email: string; message: string }) {
  await call("/api/access", { method: "POST", json: { ...json, locale: locale.get() } });
  await kv.set(ASKED, json.email.trim().toLowerCase());
}
/** The address that asked for a link from this browser. */
const ASKED = "asked", UNSURE = "unsure";
/**
 * Someone has come in with a link that was not asked for here. It may be an invitation, or someone else's link, sent so that the
 * notes of this browser end up in their account. So nothing is given to that account until the person says so.
 */
export const unsure = createAtom(false);
export async function sure(join: boolean) {
  const u = user.get();
  if (u && join) await adopt(u);
  await kv.delete(UNSURE);
  unsure.set(false);
  await queries.invalidateQueries({ queryKey: ["sync"] });
}

/** Takes the link of the email or just its token. */
export async function signInWith(link: string) {
  let token = link.trim();
  try { token = new URL(token).searchParams.get("token") ?? token; } catch { /* it was the token */ }
  const r = check(await guard(client.magicLink.verify({ query: { token } })));
  // A spent link is answered with a redirect to a page, not with an error status
  if (!r.data?.token) throw new NetError("unauthorized");
  await refreshUser();
}

/** Asks the server who we are. Offline, the last answer holds. */
export async function refreshUser() {
  if (kind.get()?.mode === "local") return;
  let s;
  try { s = check(await guard(client.getSession())); } catch (e) { if (codeOf(e) === "network") return; throw e; }
  const u = s.data?.user;
  // Signed out from elsewhere: the next sync finds out and says so
  if (!u) return;
  const next = { id: u.id, email: u.email }, known = user.get()?.id === u.id, mine = (await kv.get(ASKED)) === u.email.toLowerCase();
  if (!known && !mine) await kv.set(UNSURE, true);
  await kv.set("user", next);
  user.set(next);
  if (!known && mine) { await kv.delete(UNSURE); await adopt(next); }
  await kv.delete(ASKED);
  unsure.set(!!(await kv.get(UNSURE)));
  void queries.invalidateQueries({ queryKey: ["config"] });
  await queries.invalidateQueries({ queryKey: ["sync"] });
}

export const pendingCount = () => notes.toArray.filter(isPending).length;

async function clearUser() {
  const u = user.get();
  await kv.delete("user");
  if (u) {
    await kv.delete(`cursor:${u.id}`);
    for (const n of notes.toArray) if (n.owner === u.id) await forget(n.id);
  }
  await kv.delete(UNSURE);
  unsure.set(false);
  user.set(null);
  queries.removeQueries({ queryKey: ["sync"] });
  queries.removeQueries({ queryKey: ["admin"] });
  void queries.invalidateQueries({ queryKey: ["config"] });
}
export async function signOut() {
  const r = await guard(client.signOut());
  if (r.error && r.error.status !== 401) check(r);
  await clearUser();
}
export async function deleteAccount() {
  check(await guard(client.deleteUser()));
  await clearUser();
}
export async function clearDevice() {
  const u = user.get();
  for (const id of [...notes.keys()]) await forget(id);
  if (u) await kv.delete(`cursor:${u.id}`);
}
