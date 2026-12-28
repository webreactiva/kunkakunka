import { createFileRoute } from "@tanstack/react-router";
import { accounts, json } from "../../server/http.ts";
import { clientIp, takeDemo } from "../../server/limits.ts";

export const Route = createFileRoute("/api/demo")({
  server: { middleware: [accounts], handlers: { POST: async ({ request }) => json(await takeDemo(clientIp(request))) } },
});
