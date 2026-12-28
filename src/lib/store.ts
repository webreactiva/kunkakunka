// The notes of this device. IndexedDB is the truth; `notes` is its copy in memory, for the screens.
import { openDB, type DBSchema } from "idb";
import type { AudioRef, NoteData } from "../../shared/api.ts";
import { signal } from "./signal.ts";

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
export const db = () => (opening ??= openDB<Schema>("kunkakunka", 1, {
  upgrade(d) { for (const s of ["notes", "audio", "recording", "kv"] as const) d.createObjectStore(s); },
}));

export const notes = signal<ReadonlyMap<string, Note>>(new Map());
export const user = signal<User | null>(null);
export const loaded = signal(false);
// Other tabs of the same browser
const channel = typeof window !== "undefined" && "BroadcastChannel" in window ? new BroadcastChannel("notes") : null;

export async function load() {
  const d = await db();
  user.set(((await d.get("kv", "user")) as User | undefined) ?? null);
  notes.set(new Map((await d.getAll("notes")).map((n) => [n.id, n])));
  loaded.set(true);
  channel?.addEventListener("message", async ({ data: id }) => {
    const n = await d.get("notes", id), m = new Map(notes.get());
    if (n) m.set(id, n); else m.delete(id);
    notes.set(m);
  });
}

/** What the current user sees, newest first. */
export const visible = (all: ReadonlyMap<string, Note>, u: User | null) =>
  [...all.values()].filter((n) => !n.deleted && (n.owner === null || n.owner === u?.id)).sort((a, b) => b.createdAt - a.createdAt);

export async function save(n: Note) {
  notes.set(new Map(notes.get()).set(n.id, n));
  await (await db()).put("notes", n, n.id);
  channel?.postMessage(n.id);
}
export async function forget(id: string) {
  const m = new Map(notes.get()); m.delete(id); notes.set(m);
  const d = await db();
  await d.delete("notes", id); await d.delete("audio", id);
  channel?.postMessage(id);
}

export const onEdit = signal(0);
/** A change made by the user: it is saved here and queued for the account. */
export async function edit(id: string, change: Partial<Note>) {
  const n = notes.get().get(id);
  if (!n) return;
  await save({ ...n, ...change, updatedAt: Date.now(), dirty: true });
  onEdit.set(onEdit.get() + 1);
}
export async function remove(id: string) {
  const n = notes.get().get(id);
  if (!n) return;
  if (n.owner && n.rev) {
    await (await db()).delete("audio", id);
    await edit(id, { deleted: true, paragraphs: null, local: null });
  } else await forget(id);
}

export async function createNote(blob: Blob, title: string, createdAt = Date.now()): Promise<string> {
  const id = crypto.randomUUID();
  await (await db()).put("audio", blob, id);
  await save({
    id, title, createdAt, updatedAt: createdAt, duration: 0, lang: null, peaks: [], paragraphs: null,
    owner: user.get()?.id ?? null, rev: 0, dirty: true, deleted: false, local: { id: crypto.randomUUID(), ready: false }, remote: null,
  });
  navigator.storage?.persist?.().catch(() => {});
  return id;
}
export const localAudio = async (id: string) => (await db()).get("audio", id);
export async function setAudio(id: string, blob: Blob) { await (await db()).put("audio", blob, id); }

export const kv = {
  get: async <T,>(k: string) => (await (await db()).get("kv", k)) as T | undefined,
  set: async (k: string, v: unknown) => { await (await db()).put("kv", v, k); },
  delete: async (k: string) => { await (await db()).delete("kv", k); },
};
