import { createFileRoute } from "@tanstack/react-router";
import type { PutAudio } from "../../../shared/api.ts";
import { api, readJson } from "../../server/http.ts";
import { checkId, startAudio } from "../../server/notes.ts";

export const Route = createFileRoute("/api/notes/$id/audio")({
  server: { handlers: { POST: api(async ({ request, userId, params }) => startAudio(userId, checkId(params.id), await readJson<PutAudio>(request))) } },
});
