import { useSelector } from "@tanstack/react-store";
import { speechModel } from "../engine/model.ts";
import { models } from "../engine/models.ts";
import type { Credit } from "../engine/speech.ts";
import { useI18n } from "../i18n/index.ts";
import { Back } from "./NotePage.tsx";

const PARTS: Credit[] = [
  ["Mediabunny", "https://mediabunny.dev", "MPL-2.0"],
  ["TanStack", "https://tanstack.com", "MIT"],
  ["Pixelarticons", "https://pixelarticons.com", "MIT"],
  ["Departure Mono", "https://departuremono.com", "OFL-1.1"],
  ["Atkinson Hyperlegible Next", "https://www.brailleinstitute.org/freefont/", "OFL-1.1"],
];
/** Of every model, each thing once. */
const speech = () => new Map(models().flatMap((m): Credit[] => [[m.name, m.homepage, m.licence], ...(m.credits ?? [])]).map((c) => [c[0], c])).values();

export function About() {
  const { t, locale } = useI18n(), { langs } = useSelector(speechModel);
  const spoken = new Intl.ListFormat(locale).format(langs.map((l) => new Intl.DisplayNames(locale, { type: "language" }).of(l) ?? l));
  return (
    <section className="page">
      <Back />
      <h1>{t.tagline}</h1>
      <h2>{t.limitsTitle}</h2>
      <ul>{t.limits.map((l) => <li key={l}>{l}</li>)}<li>{t.limitLangs(spoken)}</li></ul>
      <h2>{t.whereTitle}</h2>
      <ul>{t.where.map((l) => <li key={l}>{l}</li>)}</ul>
      <h2>{t.licenceTitle}</h2>
      <p>{t.licence}</p>
      <ul>{[...speech(), ...PARTS].map(([n, u, l]) => <li key={n}><a href={u}>{n}</a> ({l})</li>)}</ul>
      <p><a href={__SOURCE_URL__}>{t.source}</a>. {t.version(__VERSION__)}</p>
    </section>
  );
}
