import { Link } from "@tanstack/react-router";
import { useI18n } from "../i18n/index.ts";
export function NotFound() {
  const { t } = useI18n();
  return <section className="page"><p>{t.notFound}</p><p><Link to="/">{t.goHome}</Link></p></section>;
}
