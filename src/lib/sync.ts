// Keeps this device and the account the same. Pull first, then push. Nothing is overwritten without having been seen.
import { CHUNK, type Config, type PutAudio, type PutNote, type SyncedNote, type SyncPage } from "../../shared/api.ts";
import { debounce } from "@tanstack/react-pacer";
import { queryOptions } from "@tanstack/react-query";
import { messages } from "../i18n/index.ts";
import { learnDemo } from "./demo.ts";
import { learnKind, LOCAL } from "./mode.ts";
import { call, NetError } from "./net.ts";
import { client } from "./query.ts";
import { edit, forget, kv, localAudio, notes, save, setAudio, user, type Note, type User } from "./store.ts";
import { toast } from "./toast.ts";

export const needsUpload = (n: Note) => !n.deleted && !!n.local?.ready && n.remote?.id !== n.local.id;
/** Also while its audio is being prepared: until then the account does not have it. */
export const isPending = (n: Note) => n.owner !== null && (n.dirty || needsUpload(n) || (!n.deleted && !!n.local && !n.local.ready));

let running: Promise<void> | null = null, again = false;
export function sync(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    // Not forever: whatever is left waits for the next time
    let times = 0;
    do { again = false; await once(); } while (again && ++times < 5);
  })().finally(() => { running = null; });
  return running;
}

async function once() {
  const u = user.get();
  if (!u) return;
  await pull(u);
  // One note that fails (too big, no space left) does not stop the others
  let failed: NetError | null = null;
  for (const id of [...notes.keys()]) {
    if (user.get()?.id !== u.id) return;
    try { await push(u, id); } catch (e) {
      if (!(e instanceof NetError) || ["network", "unauthorized", "server"].includes(e.code)) throw e;
      failed = e;
    }
  }
  if (failed) throw failed;
}

async function pull(u: User) {
  const key = `cursor:${u.id}`;
  let since = (await kv.get<number>(key)) ?? 0;
  for (let more = true; more;) {
    // Before asking: another tab may save something meanwhile
    const seen = notes.toArray.reduce((m, n) => (n.owner === u.id ? Math.max(m, n.rev) : m), since);
    const { body } = await call<SyncPage>(`/api/sync?since=${since}`);
    if (seen > body.last) { await startAgain(u); since = 0; continue; }
    for (const s of body.notes) await receive(u, s);
    since = body.cursor; more = body.more;
    await kv.set(key, since);
  }
}

/** The server has gone back to an older copy of its database. What this device has goes up again, and nothing is taken as saved. */
async function startAgain(u: User) {
  await kv.set(`cursor:${u.id}`, 0);
  for (const n of notes.toArray) if (n.owner === u.id && !n.deleted) await save({ ...n, rev: 0, dirty: true, remote: null });
}

const sameText = (a: Note, b: SyncedNote) => !b.deleted && a.title === b.title && a.lang === b.lang && JSON.stringify(a.paragraphs) === JSON.stringify(b.paragraphs);

/** `sure`: the server says that this is what it has now, whatever its version. */
async function receive(u: User, s: SyncedNote, sure = false) {
  const mine = notes.get(s.id);
  // Versions are only comparable within the same account
  if (!sure && mine && mine.owner === u.id && mine.rev >= s.rev) return;
  if (mine?.deleted) return save({ ...mine, rev: s.rev });
  if (s.deleted) {
    if (!mine) return;
    // Deleted there, changed here: the change wins and the note comes back
    return mine.dirty ? save({ ...mine, rev: s.rev, remote: null }) : forget(s.id);
  }
  if (mine?.dirty && !sameText(mine, s)) await keepCopy(u, mine);
  const { deleted: _, audio, ...data } = s;
  const keepAudio = mine?.local && (!mine.local.ready || needsUpload(mine) || mine.local.id === audio?.id);
  await save({ ...data, owner: u.id, dirty: false, deleted: false, remote: audio, local: keepAudio ? mine.local : null });
}

async function keepCopy(u: User, n: Note) {
  const id = crypto.randomUUID(), blob = n.local ? await localAudio(n.id) : undefined, t = messages();
  if (blob) await setAudio(id, blob);
  // One millisecond older: in the list it comes right after the original
  await save({ ...n, id, createdAt: n.createdAt - 1, owner: u.id, title: t.conflictCopy(n.title || t.untitled), rev: 0, dirty: true, remote: null, local: blob && n.local ? { ...n.local, id: crypto.randomUUID() } : null });
  toast(t.conflictMade);
}

async function push(u: User, id: string) {
  let n = notes.get(id);
  if (!n || n.owner !== u.id) return;
  if (n.deleted) {
    await call(`/api/notes/${id}`, { method: "DELETE" });
    return forget(id);
  }
  if (n.dirty) {
    const { title, createdAt, updatedAt, duration, lang, peaks, paragraphs } = n;
    const json: PutNote = { baseRev: n.rev, note: { title, createdAt, updatedAt, duration, lang, peaks, paragraphs } };
    const { status, body } = await call<{ rev: number; conflict?: SyncedNote }>(`/api/notes/${id}`, { method: "PUT", json }, [409]);
    if (status === 409) { if (body.conflict) await receive(u, body.conflict, true); again = true; return; }
    const now = notes.get(id);
    if (!now) return;
    // Edited while it was travelling: still pending
    await save({ ...now, rev: body.rev, dirty: now.updatedAt !== updatedAt });
  }
  n = notes.get(id);
  if (n && needsUpload(n)) await upload(n);
}

async function upload(n: Note) {
  const blob = await localAudio(n.id), audioId = n.local!.id;
  if (!blob) return;
  const json: PutAudio = { id: audioId, mime: blob.type || "audio/webm", size: blob.size };
  const { body: { have } } = await call<{ have: number[] }>(`/api/notes/${n.id}/audio`, { method: "POST", json });
  for (let i = 0; i * CHUNK < blob.size; i++) {
    if (have.includes(i)) continue;
    await call(`/api/audio/${audioId}/${i}`, { method: "PUT", body: await blob.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer() });
  }
  const { body } = await call<{ rev: number; before: number }>(`/api/audio/${audioId}`, { method: "POST" });
  const now = notes.get(n.id);
  // If the text changed on the server meanwhile, leave our version as it was: the next pull brings the change
  if (now) await save({ ...now, remote: json, rev: body.before === now.rev ? body.rev : now.rev });
  if (now && body.before !== now.rev) again = true;
}

/** The notes made without an account join it. */
export async function adopt(u: User) {
  for (const n of notes.toArray) if (n.owner === null) await edit(n.id, { owner: u.id });
}

/** As if it had just been made here: for another account, its versions and the number of its audio mean nothing. */
const anew = (n: Note, owner: string | null) => save({ ...n, owner, rev: 0, dirty: true, remote: null, local: n.local && { ...n.local, id: crypto.randomUUID() } });
/** What only this device has. */
const onlyHere = (n: Note, owner: (o: string) => boolean) => !n.deleted && n.owner !== null && owner(n.owner) && isPending(n) && (!!n.local || !n.remote);

/**
 * Without accounts there is one person, already in. When the server changes to that, or from that, what it already has stays with
 * whoever it belongs to, and what it has not seen goes on with the person who is here.
 */
async function settle(mode: Config["mode"]) {
  const u = user.get();
  if (mode === "local" && u?.id !== LOCAL) {
    const me = { id: LOCAL, email: "" };
    await kv.set("user", me);
    user.set(me);
    await adopt(me);
    for (const n of notes.toArray) if (onlyHere(n, (o) => o !== LOCAL)) await anew(n, LOCAL);
  } else if (mode !== "local" && u?.id === LOCAL) {
    await kv.delete("user");
    await kv.delete(`cursor:${LOCAL}`);
    user.set(null);
    for (const n of notes.toArray) if (onlyHere(n, (o) => o === LOCAL)) await anew(n, null);
  }
}

/** Every minute, on coming back to the page or to the network, and soon after each change. Offline, it waits. */
export const syncQuery = (u: User | null) => queryOptions({
  queryKey: ["sync", u?.id], enabled: !!u, queryFn: async () => { await sync(); return Date.now(); },
  retry: false, staleTime: 0, refetchInterval: 60_000, refetchOnWindowFocus: "always", refetchOnReconnect: "always",
});
export const configQuery = queryOptions({ queryKey: ["config"], queryFn: async () => { const { body } = await call<Config>("/api/config"); learnDemo(body.demo); await settle(body.mode); learnKind(body); return body; }, staleTime: 5 * 60_000 });

const soon = debounce(() => void client.invalidateQueries({ queryKey: ["sync"] }), { wait: 1500 });
export const syncAfterChanges = () => notes.subscribeChanges((changes) => { if (changes.some((c) => c.type !== "delete" && isPending(c.value))) soon(); });
