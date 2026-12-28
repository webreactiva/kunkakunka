import { createFileRoute } from "@tanstack/react-router";
import { CHUNK } from "../../../shared/api.ts";
import { json, readBody, signedIn } from "../../server/http.ts";
import { checkId, putChunk } from "../../server/notes.ts";

export const Route = createFileRoute("/api/audio/$id/$chunk")({
  server: {
    middleware: [signedIn],
    handlers: { PUT: async ({ request, context, params }) => json(await putChunk(context.userId, checkId(params.id), Number(params.chunk), await readBody(request, CHUNK))) },
  },
});
