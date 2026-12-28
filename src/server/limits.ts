import { createHmac } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import type { Demo } from "../../shared/api.ts";
import { database } from "./db.ts";
import { env } from "./env.ts";
import { HttpError } from "./http.ts";
import { dailyUse } from "./schema.ts";

const today = () => new Date().toISOString().slice(0, 10);
/** A code that is only good for today: neither the address nor the email is stored. */
const code = (kind: string, who: string) => `${kind}:${createHmac("sha256", env.secret ?? "dev").update(`${today()} ${who}`).digest("base64url").slice(0, 22)}`;

/** Set by serve.mjs, which knows the connection. A home has a whole /64 of IPv6, so that is what counts. */
export function clientIp(request: Request): string {
  const ip = request.headers.get("x-kunka-ip") ?? "local";
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::"), a = head.split(":").filter(Boolean), b = tail?.split(":").filter(Boolean) ?? [];
  return [...a, ...Array<string>(tail === undefined ? 0 : Math.max(0, 8 - a.length - b.length)).fill("0"), ...b].slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}

/** Goes in `who` for what is counted by the hour. */
export const thisHour = () => new Date().toISOString().slice(11, 13);

/** Counts one more and says how many there have been today. */
export async function count(kind: string, who: string): Promise<number> {
  const db = await database(), day = today();
  await db.delete(dailyUse).where(lt(dailyUse.day, day));
  const [r] = await db.insert(dailyUse).values({ key: code(kind, who), day, n: 1 })
    .onConflictDoUpdate({ target: [dailyUse.key, dailyUse.day], set: { n: sql`${dailyUse.n} + 1` } }).returning({ n: dailyUse.n });
  return r.n;
}

const { minutes, perDay } = env.demo;
export async function demoLeft(ip: string): Promise<Demo> {
  if (!perDay) return { minutes, perDay, left: 0 };
  const [r] = await (await database()).select({ n: dailyUse.n }).from(dailyUse).where(and(eq(dailyUse.key, code("demo", ip)), eq(dailyUse.day, today())));
  return { minutes, perDay, left: Math.max(0, perDay - (r?.n ?? 0)) };
}
/** One transcription of the demo. It happens in the browser: here it is only counted. */
export async function takeDemo(ip: string): Promise<Demo> {
  if (env.mode !== "demo") throw new HttpError(403, "not-allowed");
  if (!perDay) return { minutes, perDay, left: 0 };
  const n = await count("demo", ip);
  if (n > perDay) throw new HttpError(429, "demo-limit");
  return { minutes, perDay, left: perDay - n };
}
