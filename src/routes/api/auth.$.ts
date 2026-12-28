import { createFileRoute } from "@tanstack/react-router";
import { auth } from "../../server/auth.ts";
import { env } from "../../server/env.ts";
import { errors, readBody } from "../../server/http.ts";

const handle = async ({ request }: { request: Request }) => (env.mode === "local" ? new Response(null, { status: 404 }) : (await auth()).handler(request.method === "GET" ? request : new Request(request.url, { method: request.method, headers: request.headers, body: new Uint8Array(await readBody(request, 100_000)) })));
export const Route = createFileRoute("/api/auth/$")({ server: { middleware: [errors], handlers: { GET: handle, POST: handle } } });
