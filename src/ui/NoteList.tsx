import { eq, isNull, not, or, useLiveQuery } from "@tanstack/react-db";
import { useHotkey, useFormatForAria } from "@tanstack/react-hotkeys";
import { useDebouncedCallback } from "@tanstack/react-pacer";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Search } from "pixelarticons/react";
import { useMemo, useRef, useState } from "react";
import { plainText } from "../../shared/transcript.ts";
import { jobs } from "../engine/jobs.ts";
import { useI18n } from "../i18n/index.ts";
import { demo } from "../lib/demo.ts";
import { clock, day } from "../lib/format.ts";
import { KEYS } from "../lib/keys.ts";
import { notes, user, type Note } from "../lib/store.ts";
import { GetModel } from "./Model.tsx";
import { InstallApp } from "./Install.tsx";
import { useKind } from "./useKind.ts";
import { Wave, waveCols } from "./Wave.tsx";

export const noteTitle = (n: Note, untitled: string) => {
  if (n.title) return n.title;
  const first = n.paragraphs?.[0]?.slice(0, 8).map((w) => w[0]).join(" ");
  return first ? first.replace(/[,;:.]$/, "") : untitled;
};
/** What the current user sees, newest first. */
export function useNotes() {
  const id = useSelector(user, (u) => u?.id ?? "");
  return useLiveQuery({
    query: (q) => q.from({ n: notes }).where(({ n }) => not(n.deleted)).where(({ n }) => or(isNull(n.owner), eq(n.owner, id))).orderBy(({ n }) => n.createdAt, "desc"),
  }).data as Note[];
}

const root = getRouteApi("__root__");
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function NoteList() {
  const { t } = useI18n(), list = useNotes(), aria = useFormatForAria(), k = useKind(), d = useSelector(demo);
  // The search is in the address: it survives a reload, and opening a note and coming back
  const { q = "" } = root.useSearch(), navigate = useNavigate(), [typed, setTyped] = useState(q), box = useRef<HTMLInputElement>(null);
  const look = useDebouncedCallback((v: string) => void navigate({ to: ".", search: (s) => ({ ...s, q: v || undefined }), replace: true }), { wait: 150 });
  useHotkey(KEYS.search, () => box.current?.focus());
  const found = useMemo(() => {
    const w = plain(q.trim());
    return w ? list.filter((n) => plain(`${n.title} ${n.paragraphs ? plainText(n.paragraphs) : ""}`).includes(w)) : list;
  }, [list, q]);

  if (!list.length) return <div className="empty"><h1>{t.emptyTitle}</h1><p>{t.emptyBody}</p>{k.demo && (d.perDay > 0 || d.minutes > 0) && <p>{t.demoIs(d.perDay, d.minutes)}</p>}<GetModel /><InstallApp /></div>;
  return (
    <>
      <div className="search">
        <Search />
        <input ref={box} type="search" value={typed} onChange={(e) => { setTyped(e.target.value); look(e.target.value); }} placeholder={t.search} aria-label={t.search} aria-keyshortcuts={aria(KEYS.search)} />
      </div>
      {found.length ? <Rows list={found} /> : <p className="none" role="status">{t.noResults}</p>}
    </>
  );
}

/** Only the rows on screen are drawn: with years of notes it scrolls the same. */
function Rows({ list }: { list: Note[] }) {
  const { t, locale } = useI18n(), running = useSelector(jobs), scroll = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: list.length, getScrollElement: () => scroll.current, estimateSize: () => 106, overscan: 6, getItemKey: (i) => list[i].id });
  return (
    <div className="list" ref={scroll}>
      <ul style={{ height: v.getTotalSize() }}>
        {v.getVirtualItems().map(({ index, key, start }) => {
          const n = list[index], job = running.get(n.id);
          return (
            <li key={key} data-index={index} ref={v.measureElement} style={{ transform: `translateY(${start}px)` }} aria-setsize={list.length} aria-posinset={index + 1}>
              <Link to="/n/$id" params={{ id: n.id }}>
                <span className="title">{noteTitle(n, t.untitled)}</span>
                <Wave peaks={n.peaks} cols={waveCols(n.duration)} rows={8} />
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
