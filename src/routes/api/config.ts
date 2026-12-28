import { createFileRoute } from "@tanstack/react-router";
import type { Config } from "../../../shared/api.ts";
import { env } from "../../server/env.ts";
import { errors, json, who } from "../../server/http.ts";
import { clientIp, demoLeft } from "../../server/limits.ts";

export const Route = createFileRoute("/api/config")({
  server: {
    middleware: [errors],
    handlers: {
      GET: async ({ request }) => json({
        mode: env.mode, open: env.open, ai: !!env.ai.key, demo: await demoLeft(clientIp(request)), admin: !!(await who(request))?.admin,
      } satisfies Config),
    },
  },
});
