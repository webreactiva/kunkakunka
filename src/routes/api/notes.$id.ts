import { createFileRoute } from "@tanstack/react-router";
import type { PutNote } from "../../../shared/api.ts";
import { api, readJson } from "../../server/http.ts";
import { checkId, deleteNote, putNote } from "../../server/notes.ts";

export const Route = createFileRoute("/api/notes/$id")({
  server: {
    handlers: {
      PUT: api(async ({ request, userId, params }) => {
        const r = await putNote(userId, checkId(params.id), await readJson<PutNote>(request, 8_000_000));
        return "conflict" in r ? Response.json(r, { status: 409 }) : r;
      }),
      DELETE: api(async ({ userId, params }) => deleteNote(userId, checkId(params.id))),
    },
  },
});
