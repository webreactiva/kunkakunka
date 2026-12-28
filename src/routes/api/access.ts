import { createFileRoute } from "@tanstack/react-router";
import { ask, askRequest } from "../../server/access.ts";
import { accounts, HttpError, json, readJson } from "../../server/http.ts";
import { clientIp } from "../../server/limits.ts";

export const Route = createFileRoute("/api/access")({
  server: {
    middleware: [accounts],
    handlers: {
      POST: async ({ request }) => {
        const body = askRequest.safeParse(await readJson(request, 10_000));
        if (!body.success) throw new HttpError(400, "invalid");
        await ask(body.data, clientIp(request));
        return json({ ok: true });
      },
    },
  },
});
