import { createFileRoute } from "@tanstack/react-router";
import { json, signedIn } from "../../server/http.ts";
import { checkId, finishAudio, readAudio } from "../../server/notes.ts";

export const Route = createFileRoute("/api/audio/$id")({
  server: {
    middleware: [signedIn],
    handlers: {
      GET: async ({ request, context, params }) => readAudio(context.userId, checkId(params.id), request.headers.get("range")),
      // All the pieces are up
      POST: async ({ context, params }) => json(await finishAudio(context.userId, checkId(params.id))),
    },
  },
});
