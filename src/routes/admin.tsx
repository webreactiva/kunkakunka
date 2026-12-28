import { createFileRoute } from "@tanstack/react-router";
import { Admin } from "../ui/Admin.tsx";
export const Route = createFileRoute("/admin")({ component: Admin });
