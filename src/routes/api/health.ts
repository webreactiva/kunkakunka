import { createFileRoute } from "@tanstack/react-router";
import { auth } from "../../server/auth.ts";

// auth() opens the database and applies the pending migrations
export const Route = createFileRoute("/api/health")({ server: { handlers: { GET: async () => { await auth(); return Response.json({ ok: true }); } } } });
