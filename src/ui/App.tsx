import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useBlocker, useNavigate, useRouterState } from "@tanstack/react-router";
import { createAtom, useSelector } from "@tanstack/react-store";
import { ChevronDown, InfoBox, Settings2 } from "pixelarticons/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { goOn, jobs, processNew } from "../engine/jobs.ts";
import { errorText, LOCALES, messages, setLocale, useI18n, type Locale } from "../i18n/index.ts";
import { refreshUser } from "../lib/account.ts";
import { client } from "../lib/query.ts";
import { registerWorker } from "../lib/pwa.ts";
import { receive } from "../lib/incoming.ts";
import { recorder, recoverRecordings } from "../lib/recorder.ts";
import { createNote, load, loaded, outdated } from "../lib/store.ts";
import { configQuery, syncAfterChanges } from "../lib/sync.ts";
import { dismiss, toast, toasts } from "../lib/toast.ts";
import { Announce } from "./Announce.tsx";
import { WhoseLink } from "./WhoseLink.tsx";
import { Dock } from "./Dock.tsx";
import { LiveText } from "./LiveText.tsx";
import { Splash } from "./Splash.tsx";
import { NoteList } from "./NoteList.tsx";
import { SyncStatus } from "./SyncStatus.tsx";
import { Logo } from "./Logo.tsx";
import { SignIn } from "./SignIn.tsx";
import { Thanks } from "./Support.tsx";
import { useKind } from "./useKind.ts";

const Devtools = import.meta.env.DEV ? lazy(() => import("./Devtools.tsx")) : null;

/** The browser does not let the app keep anything. */
const broken = createAtom(false);
let started = false;
async function start() {
  if (started) return;
  started = true;
  registerWorker();
  try { await load(); } catch (e) { console.error(e); return broken.set(true); }
  syncAfterChanges();
  // First, how this copy is used
  void client.fetchQuery(configQuery).catch(() => {}).then(refreshUser).catch(() => {});
  const lost = await recoverRecordings();
  if (lost.length) { toast(messages().recovered); for (const id of lost) await processNew(id); }
  await goOn();
}

export function App() {
  const { t, locale } = useI18n(), ready = useSelector(loaded), path = useRouterState({ select: (s) => s.location.pathname });
  const live = useSelector(recorder, (r) => r.phase !== "off"), working = useSelector(jobs, (all) => [...all.values()].some((j) => j.phase !== "error"));
  const navigate = useNavigate(), [over, setOver] = useState(false);
  const asked = useQuery({ ...configQuery, enabled: ready }), k = useKind();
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
  useEffect(() => { if (ready && !k.locked) void receive((f) => last.current(f)); }, [ready, k.locked]);

  const old = useSelector(outdated), none = useSelector(broken);
  useEffect(() => { if (old) toast(messages().outdated, { label: messages().reload, run: () => location.reload() }, Infinity); }, [old]);

  if (none) return <main className="page broken"><h1>{t.brokenTitle}</h1><p>{t.brokenWhy}</p><button className="main fit" onClick={() => location.reload()}>{t.reload}</button></main>;
  // The first time it waits to know how this copy is used; offline there is nobody to ask
  if (!ready || (!k.known && asked.fetchStatus === "fetching")) return <Splash />;
  const brand = (
    <header className="brand">
      <Link to="/" className="name"><Logo /><span>kunkakunka</span></Link>
      <nav>
        <label className="lang">
          <select aria-label={t.language} value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
            {(Object.keys(LOCALES) as Locale[]).map((l) => <option key={l} value={l} lang={l} aria-label={LOCALES[l].name}>{l.toUpperCase()}</option>)}
          </select>
          <ChevronDown />
        </label>
        {!k.locked && <Link to="/settings" aria-label={t.settings} title={t.settings}><Settings2 /></Link>}
        <Link to="/about" aria-label={t.about} title={t.about}><InfoBox /></Link>
      </nav>
    </header>
  );
  // Nothing works without signing in
  if (k.locked) return (
    <div className="locked">
      {brand}
      <main id="main" tabIndex={-1}>{path === "/about" || path === "/signin" ? <Outlet /> : <SignIn />}</main>
      <Toasts />
    </div>
  );
  return (
    <div
      className={`app${path === "/" ? " home" : ""}${live ? " busy" : ""}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files); }}
    >
      <a className="skip" href="#main">{t.skip}</a>
      <aside id="list" tabIndex={-1}>
        {brand}
        <NoteList />
        <SyncStatus />
        <LiveText />
        <Dock onFiles={open} />
      </aside>
      <main id="main" tabIndex={-1}><Outlet /></main>
      {over && <div className="drop">{t.dropHere}</div>}
      <Announce />
      <WhoseLink />
      <Thanks />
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
