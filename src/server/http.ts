import type { ApiError } from "../../shared/api.ts";
import { auth } from "./auth.ts";

export class HttpError extends Error {
  status: number;
  code: ApiError;
  constructor(status: number, code: ApiError) { super(code); this.status = status; this.code = code; }
}

type Ctx = { request: Request; params: Record<string, string> };
type Handler = (c: { request: Request; userId: string; params: Record<string, string> }) => Promise<unknown>;

/** A JSON endpoint for a signed-in user. */
export const api = (handler: Handler) => async ({ request, params }: { request: Request; params: object }): Promise<Response> => {
  try {
    const s = await (await auth()).api.getSession({ headers: request.headers });
    if (!s) throw new HttpError(401, "unauthorized");
    const out = await handler({ request, userId: s.user.id, params: params as Ctx["params"] });
    return out instanceof Response ? out : Response.json(out ?? null, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.code }, { status: e.status });
    console.error(e);
    return Response.json({ error: "server" }, { status: 500 });
  }
};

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
