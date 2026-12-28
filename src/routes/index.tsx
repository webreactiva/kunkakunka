import { createFileRoute } from "@tanstack/react-router";
import { useI18n } from "../i18n/index.ts";

export const Route = createFileRoute("/")({ component: Home });
function Home() { return <p className="pick">{useI18n().t.pickNote}</p>; }
