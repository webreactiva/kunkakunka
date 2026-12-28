import { createFileRoute } from "@tanstack/react-router";
import { Settings } from "../ui/Settings.tsx";
export const Route = createFileRoute("/settings")({ component: Settings });
