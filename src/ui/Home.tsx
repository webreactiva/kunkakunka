import { useFormatForDisplay } from "@tanstack/react-hotkeys";
import { useI18n } from "../i18n/index.ts";
import { KEYS } from "../lib/keys.ts";
import { useNotes } from "./NoteList.tsx";

/** Beside the list, on wide screens, when no note is open. */
export function Home() {
  const { t } = useI18n(), show = useFormatForDisplay(), some = useNotes().length > 0;
  return (
    <section className="page">
      <h1>{some ? t.pickNote : t.tagline}</h1>
      <p>{t.dropHint}</p>
      <h2>{t.shortcuts}</h2>
      <dl className="shortcuts">
        {(Object.keys(KEYS) as (keyof typeof KEYS)[]).map((k) => <div key={k}><dt>{t.keys[k]}</dt><dd><kbd>{show(KEYS[k])}</kbd></dd></div>)}
      </dl>
    </section>
  );
}
