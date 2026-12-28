import { createFileRoute } from "@tanstack/react-router";
import { About } from "../ui/About.tsx";
export const Route = createFileRoute("/about")({ component: About });
