import { createFileRoute } from "@tanstack/react-router";
import { auth } from "../../server/auth.ts";
import { database } from "../../server/db.ts";
import { env } from "../../server/env.ts";

// Both open the database and apply the pending migrations
export const Route = createFileRoute("/api/health")({
  server: { handlers: { GET: async () => { await (env.mode === "local" ? database() : auth()); return Response.json({ ok: true, mode: env.mode }); } } },
});
