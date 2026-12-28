import type { ApiError } from "../../shared/api.ts";

export class NetError extends Error {
  code: ApiError | "network" | "server" | "slow-down";
  constructor(code: NetError["code"]) { super(code); this.code = code; }
}
/** Calls the API. Statuses in `ok` are returned; the rest are thrown as NetError. */
export async function call<T>(path: string, init: RequestInit & { json?: unknown } = {}, ok: number[] = []): Promise<{ status: number; body: T }> {
  const { json, ...rest } = init;
  if (json !== undefined) { rest.body = JSON.stringify(json); rest.headers = { "content-type": "application/json" }; }
  let res: Response;
  try { res = await fetch(path, rest); } catch { throw new NetError("network"); }
  const body = await res.json().catch(() => null);
  if (!res.ok && !ok.includes(res.status)) throw new NetError(body?.error ?? "server");
  return { status: res.status, body };
}
export const codeOf = (e: unknown) => (e instanceof NetError ? e.code : "server");
