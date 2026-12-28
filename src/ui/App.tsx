import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useBlocker, useNavigate, useRouterState } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { InfoBox, Settings2 } from "pixelarticons/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { jobs, processNew } from "../engine/jobs.ts";
import { errorText, LOCALES, messages, setLocale, useI18n, type Locale } from "../i18n/index.ts";
import { refreshUser } from "../lib/account.ts";
import { registerWorker } from "../lib/pwa.ts";
import { receive } from "../lib/incoming.ts";
import { recorder, recoverRecordings } from "../lib/recorder.ts";
import { createNote, load, loaded } from "../lib/store.ts";
import { configQuery, syncAfterChanges } from "../lib/sync.ts";
import { dismiss, toast, toasts } from "../lib/toast.ts";
import { Dock } from "./Dock.tsx";
import { LiveText } from "./LiveText.tsx";
import { Splash } from "./Splash.tsx";
import { NoteList } from "./NoteList.tsx";
import { SyncStatus } from "./SyncStatus.tsx";

const Devtools = import.meta.env.DEV ? lazy(() => import("./Devtools.tsx")) : null;

let started = false;
async function start() {
  if (started) return;
  started = true;
  registerWorker();
  await load();
  syncAfterChanges();
  void refreshUser().catch(() => {});
  const lost = await recoverRecordings();
  if (lost.length) { toast(messages().recovered); for (const id of lost) await processNew(id); }
}

export function App() {
  const { t, locale } = useI18n(), ready = useSelector(loaded), path = useRouterState({ select: (s) => s.location.pathname });
  const live = useSelector(recorder, (r) => r.phase !== "off"), working = useSelector(jobs, (all) => [...all.values()].some((j) => j.phase !== "error"));
  const navigate = useNavigate(), [over, setOver] = useState(false);
  useQuery(configQuery);
  useEffect(() => { void start(); }, []);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  // Moving around the app is fine; closing it would cut the recording or the transcription
  useBlocker({ shouldBlockFn: () => false, enableBeforeUnload: () => live || working });

  const open = async (files: Iterable<File>) => {
    let last = "";
    try {
      for (const f of files) {
        last = await createNote(f, f.name.replace(/\.[^.]+$/, ""));
        await processNew(last);
      }
    } catch (e) { console.error(e); toast(errorText("storage")); }
    if (last) void navigate({ to: "/n/$id", params: { id: last } });
  };

  const last = useRef(open);
  last.current = open;
  useEffect(() => { if (ready) void receive((f) => last.current(f)); }, [ready]);

  if (!ready) return <Splash />;
  return (
    <div
      className={`app${path === "/" ? " home" : ""}${live ? " busy" : ""}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files); }}
    >
      <a className="skip" href="#main">{t.skip}</a>
      <aside>
        <header className="brand">
          <Link to="/" className="name">kunkakunka</Link>
          <nav>
            {(Object.keys(LOCALES) as Locale[]).filter((l) => l !== locale).map((l) => <button key={l} lang={l} onClick={() => setLocale(l)}>{LOCALES[l].name}</button>)}
            <Link to="/settings" aria-label={t.settings} title={t.settings}><Settings2 /></Link>
            <Link to="/about" aria-label={t.about} title={t.about}><InfoBox /></Link>
          </nav>
        </header>
        <NoteList />
        <SyncStatus />
        <LiveText />
        <Dock onFiles={open} />
      </aside>
      <main id="main" tabIndex={-1}><Outlet /></main>
      {over && <div className="drop">{t.dropHere}</div>}
      <Toasts />
      {Devtools && <Suspense><Devtools /></Suspense>}
    </div>
  );
}

function Toasts() {
  const list = useSelector(toasts);
  return (
    <div className="toasts" role="status">
      {list.map((x) => (
        <p key={x.id}>{x.text}{x.action && <button onClick={() => { x.action!.run(); dismiss(x.id); }}>{x.action.label}</button>}</p>
      ))}
    </div>
  );
}
