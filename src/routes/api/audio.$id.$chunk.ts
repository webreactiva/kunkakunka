import { createFileRoute } from "@tanstack/react-router";
import { CHUNK } from "../../../shared/api.ts";
import { api, readBody } from "../../server/http.ts";
import { checkId, putChunk } from "../../server/notes.ts";

export const Route = createFileRoute("/api/audio/$id/$chunk")({
  server: { handlers: { PUT: api(async ({ request, userId, params }) => putChunk(userId, checkId(params.id), Number(params.chunk), await readBody(request, CHUNK))) } },
});
