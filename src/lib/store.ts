// The notes of this device. IndexedDB keeps them; the screens read them through a TanStack DB collection.
import { openDB, type DBSchema } from "idb";
import type { AudioRef, NoteData } from "../../shared/api.ts";
import { createCollection } from "@tanstack/react-db";
import { createAtom } from "@tanstack/react-store";

export interface Note extends NoteData {
  id: string;
  /** Account it belongs to. Null until someone signs in. */
  owner: string | null;
  /** Last version of the server this device has seen; 0 if it never got there. */
  rev: number;
  dirty: boolean;
  /** Deleted here, still to be told to the server. */
  deleted: boolean;
  /** Audio kept on this device. `ready`: it is the final copy, the one that is uploaded. */
  local: { id: string; ready: boolean } | null;
  /** Audio in the account. */
  remote: AudioRef | null;
}
export interface User { id: string; email: string }

interface Schema extends DBSchema {
  notes: { key: string; value: Note };
  audio: { key: string; value: Blob };
  recording: { key: [string, number]; value: Blob };
  kv: { key: string; value: unknown };
}
let opening: ReturnType<typeof openDB<Schema>> | undefined;
/** The app has been updated in another tab, which needs this one out of the way. */
export const outdated = createAtom(false);
export const db = () => (opening ??= openDB<Schema>("kunkakunka", 1, {
  upgrade(d) { for (const s of ["notes", "audio", "recording", "kv"] as const) d.createObjectStore(s); },
  // Without this, a future version could not change the stores while an old tab is open
  blocking(_, __, e) { (e.target as IDBDatabase).close(); opening = undefined; outdated.set(true); },
  // The browser closes it when the disk is full, among others. The next one who asks opens it again
  terminated() { opening = undefined; },
}).catch((e) => { opening = undefined; throw e; }));

export const user = createAtom<User | null>(null);
export const loaded = createAtom(false);

// Fills the collection from IndexedDB, and confirms in it what has been written there
type Change = { type: "insert" | "update"; value: Note } | { type: "delete"; key: string };
let confirmed: (c: Change) => void = () => {};
// Other tabs of the same browser
const channel = typeof window !== "undefined" && "BroadcastChannel" in window ? new BroadcastChannel("notes") : null;

/** Only what has changed: another tab may have just written something else in the same note. */
async function put(n: Note, changes: Partial<Note> = n): Promise<Note> {
  const tx = (await db()).transaction("notes", "readwrite"), now = await tx.store.get(n.id), value = now ? { ...now, ...changes } : n;
  await tx.store.put(value, n.id);
  await tx.done;
  channel?.postMessage(n.id);
  return value;
}

/** A change shows at once. If the browser has no space to keep it, it is undone and the promise fails. */
export const notes = createCollection<Note, string>({
  id: "notes", getKey: (n) => n.id, startSync: false, gcTime: 0,
  sync: {
    rowUpdateMode: "full",
    sync({ begin, write, commit, markReady, collection }) {
      confirmed = (c) => { begin(); write(c); commit(); };
      const other = async ({ data: id }: MessageEvent<string>) => {
        const n = await (await db()).get("notes", id), had = collection.has(id);
        if (n) confirmed({ type: had ? "update" : "insert", value: n }); else if (had) confirmed({ type: "delete", key: id });
      };
      void (async () => {
        const all = await (await db()).getAll("notes");
        begin(); for (const value of all) write({ type: "insert", value }); commit();
        markReady();
        channel?.addEventListener("message", other);
      })();
      return () => channel?.removeEventListener("message", other);
    },
  },
  onInsert: async ({ transaction: { mutations } }) => { for (const { modified: value } of mutations) { await put(value); confirmed({ type: "insert", value }); } },
  onUpdate: async ({ transaction: { mutations } }) => { for (const { modified, changes } of mutations) confirmed({ type: "update", value: await put(modified, changes) }); },
  onDelete: async ({ transaction: { mutations } }) => {
    const d = await db();
    for (const { key } of mutations) { await d.delete("notes", key); await d.delete("audio", key); await d.delete("audio", playing(key)); channel?.postMessage(key); confirmed({ type: "delete", key }); }
  },
});

export async function load() {
  user.set(((await (await db()).get("kv", "user")) as User | undefined) ?? null);
  await notes.preload();
  loaded.set(true);
}

export async function save(n: Note) {
  const old = notes.get(n.id);
  if (!old) return void await notes.insert(n).when("settled");
  const changed = (Object.keys(n) as (keyof Note)[]).filter((k) => !k.startsWith("$") && n[k] !== old[k]);
  if (changed.length) await notes.update(n.id, (d) => { for (const k of changed) (d as Record<string, unknown>)[k] = n[k]; }).when("settled");
}
export async function forget(id: string) { if (notes.has(id)) await notes.delete(id).when("settled"); }

/** A change made by the user: it is saved here and queued for the account. */
export async function edit(id: string, change: Partial<Note>) {
  const n = notes.get(id);
  if (n) await save({ ...n, ...change, updatedAt: Date.now(), dirty: true });
}
export async function remove(id: string) {
  const n = notes.get(id);
  if (!n) return;
  if (n.owner && n.rev) {
    await (await db()).delete("audio", id);
    await (await db()).delete("audio", playing(id));
    await edit(id, { deleted: true, paragraphs: null, local: null });
  } else await forget(id);
}

export async function createNote(blob: Blob, title: string, createdAt = Date.now()): Promise<string> {
  const id = crypto.randomUUID();
  await setAudio(id, blob);
  const made = save({
    id, title, createdAt, updatedAt: createdAt, duration: 0, lang: null, peaks: [], paragraphs: null,
    owner: user.get()?.id ?? null, rev: 0, dirty: true, deleted: false, local: { id: crypto.randomUUID(), ready: false }, remote: null,
  });
  try { await made; } catch (e) { await db().then((d) => d.delete("audio", id)).catch(() => {}); throw e; }
  navigator.storage?.persist?.().catch(() => {});
  return id;
}
/** Where the copy for the player is, if this browser needs one of its own. */
export const playing = (id: string) => `${id}:play`;
export const localAudio = async (id: string) => (await db()).get("audio", id);
export async function setAudio(id: string, blob: Blob) { await (await db()).put("audio", blob, id); }

export const kv = {
  get: async <T,>(k: string) => (await (await db()).get("kv", k)) as T | undefined,
  set: async (k: string, v: unknown) => { await (await db()).put("kv", v, k); },
  delete: async (k: string) => { await (await db()).delete("kv", k); },
};
