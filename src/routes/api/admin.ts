import { createFileRoute } from "@tanstack/react-router";
import type { People } from "../../../shared/api.ts";
import { decide, decision, people } from "../../server/access.ts";
import { env } from "../../server/env.ts";
import { accounts, admin, HttpError, json, readJson } from "../../server/http.ts";

const all = async () => json({ people: await people(), mail: !!env.smtpUrl } satisfies People);
export const Route = createFileRoute("/api/admin")({
  server: {
    middleware: [accounts, admin],
    handlers: {
      GET: all,
      PUT: async ({ request }) => {
        const body = decision.safeParse(await readJson(request, 10_000));
        if (!body.success) throw new HttpError(400, "invalid");
        await decide(body.data);
        return all();
      },
    },
  },
});
