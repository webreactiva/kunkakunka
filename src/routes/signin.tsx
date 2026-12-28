import { createFileRoute } from "@tanstack/react-router";
import { SignIn } from "../ui/SignIn.tsx";

export const Route = createFileRoute("/signin")({
  validateSearch: (s: Record<string, unknown>): { token?: string } => (typeof s.token === "string" ? { token: s.token } : {}),
  component: Page,
});
function Page() { return <SignIn token={Route.useSearch().token} />; }
