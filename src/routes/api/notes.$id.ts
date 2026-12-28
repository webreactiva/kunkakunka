import { createFileRoute } from "@tanstack/react-router";
import type { PutNote } from "../../../shared/api.ts";
import { json, readJson, signedIn } from "../../server/http.ts";
import { checkId, deleteNote, putNote } from "../../server/notes.ts";

/** An hour of talking is some 300 kB. */
const MAX_NOTE = 3_000_000;
export const Route = createFileRoute("/api/notes/$id")({
  server: {
    middleware: [signedIn],
    handlers: {
      PUT: async ({ request, context, params }) => {
        const r = await putNote(context.userId, checkId(params.id), await readJson<PutNote>(request, MAX_NOTE));
        return json(r, "conflict" in r ? 409 : 200);
      },
      DELETE: async ({ context, params }) => json(await deleteNote(context.userId, checkId(params.id))),
    },
  },
});
