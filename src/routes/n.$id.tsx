import { createFileRoute } from "@tanstack/react-router";
import { NotePage } from "../ui/NotePage.tsx";

export const Route = createFileRoute("/n/$id")({ component: Page });
function Page() { const { id } = Route.useParams(); return <NotePage key={id} id={id} />; }
