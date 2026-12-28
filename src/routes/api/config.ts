import { createFileRoute } from "@tanstack/react-router";
import type { Config } from "../../../shared/api.ts";
import { env } from "../../server/env.ts";

export const Route = createFileRoute("/api/config")({
  server: { handlers: { GET: async () => Response.json({ ai: !!env.ai.key, maxAudioBytes: env.maxAudioBytes } satisfies Config) } },
});
