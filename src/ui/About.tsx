import { Heart } from "pixelarticons/react";
import { useI18n } from "../i18n/index.ts";
import { Support } from "./Support.tsx";
import { useKind } from "./useKind.ts";
import { Back } from "./NotePage.tsx";

const PARTS = [
  ["tinyasr", "https://github.com/dkaraush/tinyasr", "GPL-3.0-or-later"],
  ["YODAS v3", "https://huggingface.co/datasets/espnet/yodas3", "CC BY 3.0"],
  ["Silero VAD", "https://github.com/snakers4/silero-vad", "MIT"],
  ["Mediabunny", "https://mediabunny.dev", "MPL-2.0"],
  ["TanStack", "https://tanstack.com", "MIT"],
  ["Pixelarticons", "https://pixelarticons.com", "MIT"],
  ["Departure Mono", "https://departuremono.com", "OFL-1.1"],
  ["Atkinson Hyperlegible Next", "https://www.brailleinstitute.org/freefont/", "OFL-1.1"],
] as const;

export function About() {
  const { t } = useI18n(), { mode } = useKind();
  return (
    <section className="page">
      <Back />
      <p className="made"><Heart />{t.madeBy} <a href="https://www.webreactiva.com" target="_blank" rel="noreferrer">webreactiva.com</a></p>
      <h1>{t.tagline}</h1>
      <Support />
      <h2>{t.limitsTitle}</h2>
      <ul>{t.limits.map((l) => <li key={l}>{l}</li>)}</ul>
      <h2>{t.whereTitle}</h2>
      <ul>{[t.where[0], ...(mode === "local" ? [t.whereLocal] : [t.whereAccount]), ...t.where.slice(1), ...(mode === "demo" ? [t.whereDemo] : [])].map((l) => <li key={l}>{l}</li>)}</ul>
      <h2>{t.licenceTitle}</h2>
      <p>{t.licence}</p>
      <ul>{PARTS.map(([n, u, l]) => <li key={n}><a href={u}>{n}</a> ({l})</li>)}</ul>
      <p><a href={__SOURCE_URL__}>{t.source}</a>. {t.version(__VERSION__)}</p>
    </section>
  );
}
