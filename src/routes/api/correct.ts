import { createFileRoute } from "@tanstack/react-router";
import type { CorrectRequest } from "../../../shared/api.ts";
import { correct } from "../../server/correct.ts";
import { api, readJson } from "../../server/http.ts";

export const Route = createFileRoute("/api/correct")({
  server: { handlers: { POST: api(async ({ request, userId }) => correct(userId, await readJson<CorrectRequest>(request, 2_000_000))) } },
});
