import { createFileRoute } from "@tanstack/react-router";
import type { PutAudio } from "../../../shared/api.ts";
import { json, readJson, signedIn } from "../../server/http.ts";
import { checkId, startAudio } from "../../server/notes.ts";

export const Route = createFileRoute("/api/notes/$id/audio")({
  server: {
    middleware: [signedIn],
    handlers: { POST: async ({ request, context, params }) => json(await startAudio(context.userId, checkId(params.id), await readJson<PutAudio>(request))) },
  },
});
