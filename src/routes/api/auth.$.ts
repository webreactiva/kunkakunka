import { createFileRoute } from "@tanstack/react-router";
import { auth } from "../../server/auth.ts";
import { env } from "../../server/env.ts";

const handle = async ({ request }: { request: Request }) => (env.mode === "local" ? new Response(null, { status: 404 }) : (await auth()).handler(request));
export const Route = createFileRoute("/api/auth/$")({ server: { handlers: { GET: handle, POST: handle } } });
