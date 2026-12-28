import { eq, useLiveQuery } from "@tanstack/react-db";
import { useHotkey, useFormatForAria } from "@tanstack/react-hotkeys";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Copy, Download, Lock, MoreHorizontal, Reload, RobotFace, Search, Trash, Undo } from "pixelarticons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { plainText, toSrt, type Paragraph } from "../../shared/transcript.ts";
import { cancel, cancelText, jobs, transcribe, type JobState } from "../engine/jobs.ts";
import { modelMB, speechModel, usualLang } from "../engine/model.ts";
import { errorText, langName, messages, useI18n } from "../i18n/index.ts";
import { demo } from "../lib/demo.ts";
import { clock, day, download, fileName } from "../lib/format.ts";
import { useSelector } from "@tanstack/react-store";
import { KEYS } from "../lib/keys.ts";
import { edit, localAudio, notes, playing, remove, setAudio, type Note } from "../lib/store.ts";
import { playsWell } from "../lib/session.ts";
import { keepFocus } from "../lib/focus.ts";
import { toast } from "../lib/toast.ts";
import { AiPanel } from "./AiPanel.tsx";
import { noteTitle } from "./NoteList.tsx";
import { useKind } from "./useKind.ts";
import { useModel } from "./Model.tsx";
import { FindBar } from "./FindBar.tsx";
import { Player, type PlayerHandle } from "./Player.tsx";
import { Transcript } from "./Transcript.tsx";

export function NotePage({ id }: { id: string }) {
  const { t } = useI18n(), { data, isReady } = useLiveQuery({ query: (q) => q.from({ n: notes }).where(({ n }) => eq(n.id, id)).findOne() }), n = data as Note | undefined;
  if (n && !n.deleted) return <Open n={n} />;
  return isReady && <section className="page"><Back /><p>{t.noteGone}</p></section>;
}
export const Back = () => <Link to="/" className="back"><ArrowLeft />{useI18n().t.back}</Link>;

function Open({ n }: { n: Note }) {
  const { t, locale } = useI18n(), job = useSelector(jobs).get(n.id), navigate = useNavigate();
  const player = useRef<PlayerHandle>(null), [now, setNow] = useState(-1), [panel, setPanel] = useState<"find" | "ai" | null>(null);
  const history = useRef<Paragraph[][]>([]), [steps, setSteps] = useState(0);
  const { src, fix, making } = useAudio(n), aria = useFormatForAria();

  const change = useCallback((next: Paragraph[]) => {
    const cur = notes.get(n.id)?.paragraphs;
    if (!cur) return;
    history.current.push(cur); setSteps(history.current.length);
    void edit(n.id, { paragraphs: next }).catch(() => toast(errorText("storage")));
  }, [n.id]);
  const undo = useCallback(() => {
    const last = history.current.pop();
    setSteps(history.current.length);
    if (last) void edit(n.id, { paragraphs: last });
  }, [n.id]);
  // After moving along the wave, the text goes to the same place
  const show = useCallback((s: number) => {
    const i = notes.get(n.id)?.paragraphs?.findLastIndex((p) => p[0][1] <= s) ?? -1;
    if (i >= 0) document.querySelectorAll(".transcript .block")[i]?.scrollIntoView();
  }, [n.id]);
  const play = useCallback((s: number) => player.current?.playFrom(s), []);

  // Inside a text box, Ctrl+Z is the box's own
  useHotkey(KEYS.undo, undo, { ignoreInputs: true, enabled: steps > 0 });
  useHotkey(KEYS.find, () => setPanel("find"), { enabled: panel === null });
  useHotkey(KEYS.play, () => player.current?.toggle());

  const title = noteTitle(n, t.untitled), name = fileName(title), text = n.paragraphs?.length ? n.paragraphs : null;
  const busy = job && job.phase !== "error";
  // The buttons change with what is being done
  const stage = `${!!text} ${!!busy && job.asr}`, last = useRef(stage);
  useEffect(() => { if (last.current !== stage) { last.current = stage; keepFocus(); } }, [stage]);
  const copy = async () => { await navigator.clipboard.writeText(plainText(text!)); toast(t.copied); };
  const saveAudio = async () => {
    const b = (await localAudio(n.id)) ?? (n.remote && (await fetch(`/api/audio/${n.remote.id}`).then((r) => (r.ok ? r.blob() : null), () => null)));
    if (b) download(b, `${name}.${b.type.includes("webm") ? "webm" : (b.type.split("/")[1] ?? "audio").replace("mpeg", "mp3")}`);
    else toast(errorText("network"));
  };

  return (
    <article className="note">
      <header>
        <Back />
        <TitleField key={n.title} value={n.title} placeholder={title} label={t.titleLabel} onSave={(v) => void edit(n.id, { title: v })} />
        <p className="meta">
          <time dateTime={new Date(n.createdAt).toISOString()}>{day(n.createdAt, locale)}</time>
          {n.duration > 0 && <span>{clock(n.duration)}</span>}
          {n.lang && <span>{langName(n.lang, locale)}</span>}
          {text && <span>{t.words(text.reduce((s, p) => s + p.length, 0))}</span>}
        </p>
        {src && <Player ref={player} src={src} onFail={fix} peaks={n.peaks} duration={n.duration} onTime={setNow} onSeek={show} />}
        {making !== null && <label className="wide">{t.makingAudio}<progress value={making} /></label>}
        {!src && !n.local && !n.remote && <p className="hint">{t.audioElsewhere}</p>}
        {text && !(busy && job.asr) && (
          <div className="keys tools">
            <button aria-label={t.copy} onClick={() => void copy()}><Copy />{t.copyShort}</button>
            <button aria-label={t.find} aria-expanded={panel === "find"} aria-keyshortcuts={aria(KEYS.find)} onClick={() => setPanel(panel === "find" ? null : "find")}><Search />{t.findShort}</button>
            <button aria-label={t.aiFix} onClick={() => setPanel("ai")}><RobotFace />{t.aiShort}</button>
            <button onClick={undo} disabled={!steps} aria-keyshortcuts={aria(KEYS.undo)}><Undo />{t.undo}</button>
            <More>
              <button onClick={() => download(new Blob([plainText(text) + "\n"], { type: "text/plain" }), `${name}.txt`)}><Download />{t.downloadTxt}</button>
              <button onClick={() => download(new Blob([toSrt(text)], { type: "application/x-subrip" }), `${name}.srt`)}><Download />{t.downloadSrt}</button>
              <button onClick={() => void saveAudio()}><Download />{t.downloadAudio}</button>
              <Again n={n} />
              <DeleteButton n={n} onDone={() => void navigate({ to: "/" })} />
            </More>
          </div>
        )}
        {panel === "find" && text && <FindBar paragraphs={text} onChange={change} onUndo={undo} onClose={() => setPanel(null)} />}
      </header>
      {panel === "ai" && text && <AiPanel n={n} onChange={change} onUndo={undo} onClose={() => setPanel(null)} />}

      {job && <Progress id={n.id} job={job} />}
      {!text && !busy && (
        <>
          {n.paragraphs && <p>{t.noSpeech}</p>}
          {(n.local || n.remote) && <Ask n={n} />}
          <p><DeleteButton n={n} onDone={() => void navigate({ to: "/" })} /></p>
        </>
      )}
      {busy && job.asr ? job.paragraphs.map((p, i) => <p key={i} className="draft">{p.map((w) => w[0]).join(" ")}</p>)
        : text && <><p className="hint">{t.editHint}</p><Transcript paragraphs={text} lang={n.lang} now={now} onPlay={play} onChange={change} /></>}
    </article>
  );
}

/**
 * From this device if it is here; if not, from the account. Where the format is not to be trusted, a copy in another one, which is
 * kept for the next time if it took a while. `making`: how much of it is done. `fix`: the player has failed.
 */
function useAudio(n: Note) {
  const [src, setSrc] = useState<string | null>(null), [making, setMaking] = useState<number | null>(null), url = useRef<string | null>(null), tried = useRef(false);
  const local = n.local && `${n.local.id}${n.local.ready}`, remote = n.remote?.id, mime = n.remote?.mime, turn = useRef(0);
  const show = (b: Blob) => { if (url.current) URL.revokeObjectURL(url.current); setSrc((url.current = URL.createObjectURL(b))); };
  const original = async (): Promise<Blob> => (await localAudio(n.id)) ?? (await fetch(`/api/audio/${remote}`).then((r) => (r.ok ? r.blob() : Promise.reject<Blob>(new Error(`${r.status}`)))));
  const another = async () => {
    const mine = turn.current;
    tried.current = true;
    setMaking(0);
    try {
      const kept = await localAudio(playing(n.id)), b = kept ?? (await (await import("../lib/playable.ts")).toPlayable(await original(), n.duration, (p) => { if (mine === turn.current) setMaking(p); }));
      // A WAV is quick to make and takes a lot of space
      if (!kept && b.type !== "audio/wav") await setAudio(playing(n.id), b).catch(() => {});
      if (mine === turn.current) show(b);
    } catch (e) {
      console.warn("audio:", e);
      if (mine === turn.current) toast(navigator.onLine ? messages().cannotPlay : errorText("network"));
    } finally { if (mine === turn.current) setMaking(null); }
  };
  useEffect(() => {
    const mine = ++turn.current;
    tried.current = false;
    void (async () => {
      const b = local ? await localAudio(n.id) : undefined;
      if (mine !== turn.current) return;
      if (!b && !remote) return setSrc(null);
      if (!playsWell(b ? b.type : mime!)) { setSrc(null); return another(); }
      if (b) show(b); else setSrc(`/api/audio/${remote}`);
    })();
    return () => { turn.current++; setMaking(null); if (url.current) URL.revokeObjectURL(url.current); url.current = null; };
  }, [n.id, local, local ? null : remote]);
  const fix = () => {
    if (!tried.current) return void another();
    toast(messages().cannotPlay);
  };
  return { src, fix, making };
}

function TitleField({ value, placeholder, label, onSave }: { value: string; placeholder: string; label: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <input className="title" value={v} placeholder={placeholder} aria-label={label} maxLength={300} onChange={(e) => setV(e.target.value)}
      onBlur={() => { if (v.trim() !== value) onSave(v.trim()); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
  );
}

function More({ children }: { children: React.ReactNode }) {
  const { t } = useI18n(), ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const d = ref.current!;
      if (e instanceof KeyboardEvent ? e.key === "Escape" && d.open : !d.contains(e.target as Node)) { d.open = false; if (e instanceof KeyboardEvent) d.querySelector("summary")!.focus(); }
    };
    addEventListener("pointerdown", close); addEventListener("keydown", close);
    return () => { removeEventListener("pointerdown", close); removeEventListener("keydown", close); };
  }, []);
  return <details className="more" ref={ref} onClick={(e) => { if ((e.target as Element).closest("button")) ref.current!.open = false; }}><summary><MoreHorizontal />{t.more}</summary><div>{children}</div></details>;
}

function DeleteButton({ n, onDone }: { n: Note; onDone: () => void }) {
  const { t } = useI18n();
  return <button className="danger" onClick={() => { if (confirm(t.deleteNoteAsk)) { cancel(n.id); void remove(n.id); onDone(); requestAnimationFrame(() => keepFocus()); } }}><Trash />{t.deleteNote}</button>;
}
/** What the demo lets do with this note. With an account there are no limits. */
function useLimits(n: Note) {
  const { demo: on, open } = useKind(), d = useSelector(demo);
  return { ...d, demo: on, open, long: on && d.minutes > 0 && n.duration > d.minutes * 60 + 5, spent: on && d.perDay > 0 && !d.left };
}
function Again({ n }: { n: Note }) {
  const { t } = useI18n(), d = useLimits(n);
  // It would delete the text without being able to make it again
  if (d.long || d.spent) return null;
  return <button onClick={() => { if (confirm(t.transcribeAgainAsk)) void edit(n.id, { paragraphs: null }); }}><Reload />{t.transcribeAgain}</button>;
}

function Ask({ n }: { n: Note }) {
  const { t, locale } = useI18n(), model = useSelector(speechModel), [lang, setLang] = useState(usualLang(model)), have = useModel(), d = useLimits(n);
  if (d.long || d.spent) return <div className="notice"><Lock /><p><strong>{d.long ? t.demoLong(d.minutes) : t.demoSpent(d.perDay)}</strong> {d.long ? t.demoLongWhy : t.demoSpentWhy} <Link to="/signin">{d.open ? t.signIn : t.askAccess}</Link></p></div>;
  return (
    <form className="ask" onSubmit={(e) => { e.preventDefault(); transcribe(n.id, lang); }}>
      <label>{t.spokenLang}
        <select value={lang} onChange={(e) => setLang(e.target.value)}>
          {model.detects && <option value="auto">{t.auto}</option>}
          {model.langs.map((l) => <option key={l} value={l}>{langName(l, locale)}</option>)}
        </select>
      </label>
      {have === false && <div className="notice"><Download /><p><strong>{t.modelTitle(modelMB(model))}</strong> {t.modelWhy}</p></div>}
      <button className="main" disabled={have === undefined}>{have === false ? t.downloadAndTranscribe : t.transcribe}</button>
      <p className="hint">{t.privacyLine}{!d.demo && ` ${t.thenSaved}`}{d.demo && d.perDay > 0 && ` ${t.demoLeft(d.left, d.perDay)}`}</p>
    </form>
  );
}

function Progress({ id, job }: { id: string; job: JobState }) {
  const { t, locale } = useI18n(), p = Math.round(job.done * 100);
  if (job.phase === "error") return <p className="error" role="alert">{errorText(job.error!)}</p>;
  const text = job.phase === "queued" ? t.queued : job.phase === "download" ? t.downloading(Math.round(job.done * job.mb), job.mb) : !job.asr ? t.compressing : job.phase === "starting" ? t.starting : t.transcribing(p);
  return (
    <div className="progress">
      <label>{text}{job.lang && <>. {t.heardLang(langName(job.lang, locale))}</>}<progress value={job.phase === "download" || job.phase === "work" ? job.done : undefined} /></label>
      {job.asr && <button onClick={() => cancelText(id)}>{t.cancel}</button>}
    </div>
  );
}
