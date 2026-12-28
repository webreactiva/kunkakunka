import { createFileRoute } from "@tanstack/react-router";
import { Diagnostics } from "../ui/Diagnostics.tsx";
export const Route = createFileRoute("/diagnostics")({ component: Diagnostics });
