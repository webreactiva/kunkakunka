import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { plainText } from "../../shared/transcript.ts";
import { jobs, processNew } from "../engine/jobs.ts";
import { errorText, messages, useI18n } from "../i18n/index.ts";
import { refreshUser } from "../lib/account.ts";
import { clock, day } from "../lib/format.ts";
import { registerWorker } from "../lib/pwa.ts";
import { recorder, recoverRecordings } from "../lib/recorder.ts";
import { useSignal } from "../lib/signal.ts";
import { createNote, load, loaded, notes, user, visible, type Note } from "../lib/store.ts";
import { startSync } from "../lib/sync.ts";
import { dismiss, toast, toasts } from "../lib/toast.ts";
import { Dock } from "./Dock.tsx";
import { SyncStatus } from "./SyncStatus.tsx";
import { Wave } from "./Wave.tsx";

let started = false;
async function start() {
  if (started) return;
  started = true;
  registerWorker();
  await load();
  startSync();
  void refreshUser().catch(() => {});
  const lost = await recoverRecordings();
  if (lost.length) { toast(messages().recovered); for (const id of lost) await processNew(id); }
}

export function App() {
  const { t, locale } = useI18n(), ready = useSignal(loaded), path = useRouterState({ select: (s) => s.location.pathname });
  const live = useSyncExternalStore(recorder.subscribe, () => recorder.get().phase !== "off", () => false), navigate = useNavigate(), [over, setOver] = useState(false);
  useEffect(() => { void start(); }, []);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (recorder.get().phase !== "off" || [...jobs.get().values()].some((j) => j.phase !== "error")) e.preventDefault();
    };
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, []);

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

  if (!ready) return null;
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
          <nav><Link to="/settings">{t.settings}</Link><Link to="/about">{t.about}</Link></nav>
        </header>
        <NoteList />
        <SyncStatus />
        <Dock onFiles={open} />
      </aside>
      <main id="main" tabIndex={-1}><Outlet /></main>
      {over && <div className="drop">{t.dropHere}</div>}
      <Toasts />
    </div>
  );
}

export const noteTitle = (n: Note, untitled: string) => {
  if (n.title) return n.title;
  const first = n.paragraphs?.[0]?.slice(0, 8).map((w) => w[0]).join(" ");
  return first ? first.replace(/[,;:.]$/, "") : untitled;
};

function NoteList() {
  const { t, locale } = useI18n(), all = useSignal(notes), u = useSignal(user), running = useSignal(jobs), [q, setQ] = useState("");
  const list = useMemo(() => visible(all, u), [all, u]);
  const found = useMemo(() => {
    const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(), w = plain(q.trim());
    return w ? list.filter((n) => plain(`${n.title} ${n.paragraphs ? plainText(n.paragraphs) : ""}`).includes(w)) : list;
  }, [list, q]);

  if (!list.length) return <div className="empty"><h1>{t.emptyTitle}</h1><p>{t.emptyBody}</p></div>;
  return (
    <div className="list">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} />
      {!found.length && <p className="none">{t.noResults}</p>}
      <ul>
        {found.map((n) => {
          const job = running.get(n.id);
          return (
            <li key={n.id}>
              <Link to="/n/$id" params={{ id: n.id }}>
                <span className="title">{noteTitle(n, t.untitled)}</span>
                <Wave peaks={n.peaks} bars={26} />
                <span className="meta">
                  <time dateTime={new Date(n.createdAt).toISOString()}>{day(n.createdAt, locale)}</time>
                  {n.duration > 0 && <span>{clock(n.duration)}</span>}
                  {job?.asr && job.phase === "work" ? <span>{t.transcribing(Math.round(job.done * 100))}</span> : !n.paragraphs && <span>{t.notTranscribed}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Toasts() {
  const list = useSignal(toasts);
  return (
    <div className="toasts" role="status">
      {list.map((x) => (
        <p key={x.id}>{x.text}{x.action && <button onClick={() => { x.action!.run(); dismiss(x.id); }}>{x.action.label}</button>}</p>
      ))}
    </div>
  );
}
