import { createMiddleware } from "@tanstack/react-start";
import type { ApiError } from "../../shared/api.ts";
import { isAdmin, mayEnter } from "./access.ts";
import { auth } from "./auth.ts";
import { env } from "./env.ts";
import { clientIp } from "./limits.ts";
import { LOCAL, localUser } from "./notes.ts";

export class HttpError extends Error {
  status: number;
  code: ApiError;
  constructor(status: number, code: ApiError) { super(code); this.status = status; this.code = code; }
}

export const json = (body: unknown, status = 200) => Response.json(body ?? null, { status, headers: { "cache-control": "no-store" } });

/** Errors as JSON, with a code the screens know how to explain. */
export const errors = createMiddleware().server(async ({ next }) => {
  try { return await next(); } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code }, e.status);
    console.error(e);
    return json({ error: "server" }, 500);
  }
});
// This network, a private one or a VPN such as Tailscale (100.64.0.0/10)
const NEAR = /^(local$|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0:0:0:0$|f[cd]|fe[89ab])/i;
const NAMED = new URL(env.baseUrl).host;
/**
 * Without accounts, what protects the notes is where the request comes from: a nearby address, asking for this server by a name that
 * is its own (another website could point its name here), and from its own pages.
 */
export function checkLocal(request: Request) {
  const host = request.headers.get("host") ?? new URL(request.url).host, name = host.replace(/:\d+$/, ""), origin = request.headers.get("origin"), site = request.headers.get("sec-fetch-site");
  const own = host === NAMED || name === "localhost" || name === "[::1]" || (/^[\d.]+$/.test(name) && NEAR.test(name));
  const mine = (!origin || origin.replace(/^https?:\/\//, "") === host) && (!site || site === "same-origin" || site === "none");
  if (!own || !mine || !NEAR.test(clientIp(request))) throw new HttpError(403, "not-local");
}
/** For what only exists where there are accounts. */
export const accounts = createMiddleware().middleware([errors]).server(async ({ next }) => {
  if (env.mode === "local") throw new HttpError(404, "not-found");
  return next();
});
export async function who(request: Request) {
  if (env.mode === "local") {
    checkLocal(request);
    await localUser();
    return { id: LOCAL, admin: false };
  }
  const s = await (await auth()).api.getSession({ headers: request.headers });
  // Each time: access can also be closed from the configuration
  return s && (await mayEnter(s.user.email)) ? { id: s.user.id, admin: isAdmin(s.user.email) } : null;
}
/** For signed-in users only. The handlers get their `userId`. */
export const signedIn = createMiddleware().middleware([errors]).server(async ({ next, request }) => {
  const u = await who(request);
  if (!u) throw new HttpError(401, "unauthorized");
  return next({ context: { userId: u.id } });
});
export const admin = createMiddleware().middleware([errors]).server(async ({ next, request }) => {
  const u = await who(request);
  if (!u?.admin) throw new HttpError(u ? 403 : 401, u ? "not-allowed" : "unauthorized");
  return next();
});

/** The body, never reading more than the limit. */
export async function readBody(request: Request, limit: number): Promise<Buffer> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) throw new HttpError(413, "too-large");
  const parts: Uint8Array[] = [];
  let n = 0;
  if (request.body) for (const r = request.body.getReader(); ;) {
    const { done, value } = await r.read();
    if (done) break;
    if ((n += value.length) > limit) { await r.cancel(); throw new HttpError(413, "too-large"); }
    parts.push(value);
  }
  return Buffer.concat(parts);
}
export async function readJson<T>(request: Request, limit = 100_000): Promise<T> {
  const b = await readBody(request, limit);
  try { return JSON.parse(b.toString("utf8")) as T; } catch { throw new HttpError(400, "invalid"); }
}
