import { createFileRoute } from "@tanstack/react-router";
import { correct, correctRequest } from "../../server/correct.ts";
import { HttpError, json, readJson, signedIn } from "../../server/http.ts";

export const Route = createFileRoute("/api/correct")({
  server: {
    middleware: [signedIn],
    handlers: {
      POST: async ({ request, context }) => {
        const body = correctRequest.safeParse(await readJson(request, 2_000_000));
        if (!body.success) throw new HttpError(400, "invalid");
        return json(await correct(context.userId, body.data));
      },
    },
  },
});
