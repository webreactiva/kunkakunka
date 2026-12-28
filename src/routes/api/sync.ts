import { createFileRoute } from "@tanstack/react-router";
import { api } from "../../server/http.ts";
import { changesSince } from "../../server/notes.ts";

export const Route = createFileRoute("/api/sync")({
  server: { handlers: { GET: api(async ({ request, userId }) => changesSince(userId, Math.max(0, Number(new URL(request.url).searchParams.get("since")) || 0))) } },
});
