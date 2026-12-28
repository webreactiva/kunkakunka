import { createFileRoute } from "@tanstack/react-router";
import { json, signedIn } from "../../server/http.ts";
import { changesSince } from "../../server/notes.ts";

export const Route = createFileRoute("/api/sync")({
  server: {
    middleware: [signedIn],
    handlers: { GET: async ({ request, context }) => json(await changesSince(context.userId, Math.max(0, Number(new URL(request.url).searchParams.get("since")) || 0))) },
  },
});
