import { createFileRoute } from "@tanstack/react-router";
import { api } from "../../server/http.ts";
import { checkId, finishAudio, readAudio } from "../../server/notes.ts";

export const Route = createFileRoute("/api/audio/$id")({
  server: {
    handlers: {
      GET: api(async ({ request, userId, params }) => readAudio(userId, checkId(params.id), request.headers.get("range"))),
      // All the pieces are up
      POST: api(async ({ userId, params }) => finishAudio(userId, checkId(params.id))),
    },
  },
});
