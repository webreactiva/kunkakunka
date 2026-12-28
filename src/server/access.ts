// The closed beta: who can come in. People ask with a form, an administrator lets them in, and the way in is always an email.
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../../shared/api.ts";
import { auth } from "./auth.ts";
import { database } from "./db.ts";
import { env } from "./env.ts";
import { HttpError } from "./http.ts";
import { count } from "./limits.ts";
import { sendNewRequest } from "./mail.ts";
import { access, session, user } from "./schema.ts";

const email = z.string().trim().toLowerCase().max(200).pipe(z.email());
const locale = z.enum(["en", "es"]).catch("en");
export const askRequest = z.object({ email, locale, message: z.string().trim().max(1000).default("") });
export const decision = z.object({ email, locale: locale.optional(), do: z.enum(["invite", "close", "forget"]) });

export const isAdmin = (e: string) => env.adminEmails.includes(e.toLowerCase());
export async function mayEnter(e: string): Promise<boolean> {
  const key = e.toLowerCase();
  if (isAdmin(key) || env.allowedEmails.includes(key)) return true;
  const [r] = await (await database()).select({ status: access.status }).from(access).where(eq(access.email, key));
  return env.open ? r?.status !== "out" : r?.status === "in";
}

const sendLink = async (to: string, lang: string, invite: boolean) =>
  void (await (await auth()).api.signInMagicLink({ body: { email: to, metadata: { locale: lang, invite } }, headers: new Headers() }));

/** Someone made an account by themselves: they go on the list, so an administrator can close it. */
export async function joined(e: string) {
  const now = Date.now(), row = { status: "in", updatedAt: now } as const;
  if (env.open) await (await database()).insert(access).values({ email: e.toLowerCase(), message: "", locale: "en", createdAt: now, ...row }).onConflictDoUpdate({ target: access.email, set: row });
}

/** From the public form. It answers the same to everyone, so nobody can find out who is in. */
export async function ask({ email: to, locale: lang, message }: z.infer<typeof askRequest>, ip: string) {
  if ((await count("ask", ip)) > 5) throw new HttpError(429, "ask-limit");
  // Without waiting: how long an email takes would also tell
  void (async () => {
    if (await mayEnter(to)) { if ((await count("link", to)) <= 10) await sendLink(to, lang, false); return; }
    // Nobody asks for a place in a private copy: its administrators invite
    if (env.mode !== "demo" || env.open) return;
    const now = Date.now();
    const added = await (await database()).insert(access).values({ email: to, status: "asked", message, locale: lang, createdAt: now, updatedAt: now }).onConflictDoNothing().returning();
    if (added.length && (await count("notice", "admins")) <= 20) await sendNewRequest(env.adminEmails, to, message);
  })().catch((e) => console.error("access:", e));
}

export async function people(): Promise<Person[]> {
  const db = await database();
  const rows = await db.select({ email: access.email, status: access.status, message: access.message, createdAt: access.createdAt, entered: user.id })
    .from(access).leftJoin(user, eq(user.email, access.email)).orderBy(desc(access.updatedAt));
  return rows.map((r) => ({ ...r, entered: r.entered !== null }));
}

export async function decide(d: z.infer<typeof decision>) {
  const db = await database(), now = Date.now(), is = eq(access.email, d.email);
  const [old] = await db.select().from(access).where(is);
  if (d.do === "invite") {
    const lang = d.locale ?? old?.locale ?? "en";
    await db.insert(access).values({ email: d.email, status: "in", message: "", locale: lang, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: access.email, set: { status: "in", locale: lang, updatedAt: now } });
    try { await sendLink(d.email, lang, true); } catch (e) { console.error("mail:", e); throw new HttpError(502, "mail-failed"); }
    return;
  }
  if (!old) throw new HttpError(404, "not-found");
  if (d.do === "forget") {
    if (old.status === "in") throw new HttpError(409, "conflict");
    await db.delete(access).where(is);
    return;
  }
  // Out at once, on every device. Their notes stay on the server, in case they come back
  await db.update(access).set({ status: "out", updatedAt: now }).where(is);
  const [u] = await db.select({ id: user.id }).from(user).where(eq(user.email, d.email));
  if (u) await db.delete(session).where(eq(session.userId, u.id));
}
