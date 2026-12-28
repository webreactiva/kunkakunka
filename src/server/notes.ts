import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, lte, max, ne, notInArray, sql, sum, type SQL } from "drizzle-orm";
import { CHUNK, type AudioRef, type NoteData, type PutAudio, type PutNote, type SyncedNote, type SyncPage } from "../../shared/api.ts";
import type { Paragraph } from "../../shared/transcript.ts";
import { database, type Db } from "./db.ts";
import { env } from "./env.ts";
import { HttpError } from "./http.ts";
import { aiUse, audio, audioChunk, note, user } from "./schema.ts";

const PAGE = 20, PAGE_BYTES = 4e6;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Row = typeof note.$inferSelect;

const ID = /^[A-Za-z0-9-]{8,64}$/;
export function checkId(id: unknown): string {
  if (typeof id !== "string" || !ID.test(id)) throw new HttpError(400, "invalid");
  return id;
}

const isParagraphs = (v: unknown): v is Paragraph[] => Array.isArray(v) && v.every((p) => Array.isArray(p) && p.every((w) =>
  Array.isArray(w) && w.length === 3 && typeof w[0] === "string" && Number.isFinite(w[1]) && Number.isFinite(w[2])));

function checkNote(n: NoteData | undefined): NoteData {
  const ok = n && typeof n.title === "string" && n.title.length <= 500
    && [n.createdAt, n.updatedAt, n.duration].every((v) => Number.isFinite(v) && v >= 0)
    && (n.lang === null || (typeof n.lang === "string" && n.lang.length <= 10))
    && Array.isArray(n.peaks) && n.peaks.length <= 200 && n.peaks.every(Number.isFinite)
    && (n.paragraphs === null || isParagraphs(n.paragraphs));
  if (!ok) throw new HttpError(400, "invalid");
  return n;
}

const nextRev = async (tx: Tx, userId: string) =>
  ((await tx.select({ m: max(note.rev) }).from(note).where(eq(note.userId, userId)))[0]?.m ?? 0) + 1;

const mine = (userId: string, id: string) => and(eq(note.userId, userId), eq(note.id, id));

function toSynced(r: Row, a: AudioRef | undefined): SyncedNote {
  if (r.deleted) return { id: r.id, rev: r.rev, deleted: true };
  return {
    id: r.id, rev: r.rev, deleted: false, title: r.title, createdAt: r.createdAt, updatedAt: r.updatedAt,
    duration: r.duration / 1000, lang: r.lang, peaks: r.peaks ?? [], paragraphs: r.paragraphs, audio: a ?? null,
  };
}

async function withAudio(db: Db | Tx, rows: Row[]): Promise<SyncedNote[]> {
  const ids = rows.flatMap((r) => (r.audioId ? [r.audioId] : []));
  const refs = ids.length ? await db.select({ id: audio.id, mime: audio.mime, size: audio.size }).from(audio).where(inArray(audio.id, ids)) : [];
  return rows.map((r) => toSynced(r, refs.find((a) => a.id === r.audioId)));
}

/** What a note takes, without its audio. */
const weight = sql<number>`500 + octet_length(coalesce(${note.paragraphs}, '')) + octet_length(coalesce(${note.peaks}, ''))`;

export async function changesSince(userId: string, since: number): Promise<SyncPage> {
  const db = await database();
  const next = await db.select({ rev: note.rev, bytes: weight }).from(note).where(and(eq(note.userId, userId), gt(note.rev, since))).orderBy(asc(note.rev)).limit(PAGE + 1);
  const [{ last }] = await db.select({ last: max(note.rev) }).from(note).where(eq(note.userId, userId));
  // At least one, however big
  let n = 0;
  for (let bytes = 0; n < Math.min(PAGE, next.length) && (!n || bytes + next[n].bytes <= PAGE_BYTES); n++) bytes += next[n].bytes;
  const cursor = next[n - 1]?.rev ?? since;
  const page = n ? await db.select().from(note).where(and(eq(note.userId, userId), gt(note.rev, since), lte(note.rev, cursor))).orderBy(asc(note.rev)) : [];
  return { notes: await withAudio(db, page), cursor, more: next.length > n, last: last ?? 0 };
}

/** Bytes in the account, with the text of the notes, except `noteId`, and the audios that `which` says. */
async function used(tx: Tx, userId: string, noteId: string | null, which: SQL): Promise<number> {
  const [t] = await tx.select({ n: sum(weight) }).from(note).where(and(eq(note.userId, userId), noteId ? ne(note.id, noteId) : undefined));
  const [a] = await tx.select({ n: sum(audio.size) }).from(audio).where(and(eq(audio.userId, userId), which));
  return Number(t.n ?? 0) + Number(a.n ?? 0);
}

/** Saves a note if the device had seen its last version. If not, returns the one the server has. */
export async function putNote(userId: string, id: string, body: PutNote): Promise<{ rev: number } | { conflict: SyncedNote }> {
  const n = checkNote(body?.note), db = await database();
  return db.transaction(async (tx) => {
    const [cur] = await tx.select().from(note).where(mine(userId, id));
    if (cur && cur.rev !== body.baseRev) return { conflict: (await withAudio(tx, [cur]))[0] };
    if (env.maxUserBytes < Infinity && (await used(tx, userId, id, inArray(audio.id, tx.select({ id: note.audioId }).from(note).where(and(eq(note.userId, userId), isNotNull(note.audioId)))))) + JSON.stringify([n.paragraphs, n.peaks]).length > env.maxUserBytes) throw new HttpError(413, "quota");
    const rev = await nextRev(tx, userId);
    const row = {
      rev, deleted: false, title: n.title, createdAt: Math.round(n.createdAt), updatedAt: Math.round(n.updatedAt),
      duration: Math.round(n.duration * 1000), lang: n.lang, peaks: n.peaks, paragraphs: n.paragraphs,
    };
    await tx.insert(note).values({ userId, id, ...row }).onConflictDoUpdate({ target: [note.userId, note.id], set: row });
    return { rev };
  });
}

/** Leaves a mark so that the other devices delete it too. */
export async function deleteNote(userId: string, id: string): Promise<{ rev: number }> {
  const db = await database();
  return db.transaction(async (tx) => {
    const rev = await nextRev(tx, userId);
    const gone = { rev, deleted: true, title: "", createdAt: 0, updatedAt: 0, duration: 0, lang: null, peaks: null, paragraphs: null, audioId: null };
    await tx.insert(note).values({ userId, id, ...gone }).onConflictDoUpdate({ target: [note.userId, note.id], set: gone });
    await dropAudio(tx, userId, id);
    return { rev };
  });
}

async function dropAudio(tx: Tx, userId: string, noteId: string, keep?: string) {
  const old = await tx.select({ id: audio.id }).from(audio).where(and(eq(audio.userId, userId), eq(audio.noteId, noteId), keep ? ne(audio.id, keep) : undefined));
  if (!old.length) return;
  const ids = old.map((a) => a.id);
  await tx.delete(audioChunk).where(inArray(audioChunk.audioId, ids));
  await tx.delete(audio).where(inArray(audio.id, ids));
}

/** Starts an upload, or goes on with one that was cut: says which pieces are already here. */
export async function startAudio(userId: string, noteId: string, a: PutAudio): Promise<{ have: number[] }> {
  const id = checkId(a?.id);
  if (!/^(audio|video)\/[\w.+-]+(;.*)?$/.test(a.mime) || !Number.isInteger(a.size) || a.size <= 0) throw new HttpError(400, "invalid");
  if (a.size > env.maxAudioBytes) throw new HttpError(413, "too-large");
  const db = await database();
  return db.transaction(async (tx) => {
    const [n] = await tx.select({ id: note.id, audioId: note.audioId }).from(note).where(and(mine(userId, noteId), eq(note.deleted, false)));
    if (!n) throw new HttpError(404, "not-found");
    const [cur] = await tx.select().from(audio).where(eq(audio.id, id));
    if (cur) {
      if (cur.userId !== userId || cur.noteId !== noteId || cur.size !== a.size) throw new HttpError(409, "conflict");
      return { have: (await tx.select({ i: audioChunk.i }).from(audioChunk).where(eq(audioChunk.audioId, id))).map((c) => c.i) };
    }
    // Uploads nobody finished in a day do not count, and go away
    const stale = await tx.select({ id: audio.id }).from(audio).leftJoin(note, eq(note.audioId, audio.id))
      .where(and(eq(audio.userId, userId), isNull(note.id), lt(audio.createdAt, Date.now() - 864e5)));
    if (stale.length) {
      const ids = stale.map((s) => s.id);
      await tx.delete(audioChunk).where(inArray(audioChunk.audioId, ids));
      await tx.delete(audio).where(inArray(audio.id, ids));
    }
    // Unfinished ones too. The audio it has now goes away when this one is complete
    if ((await used(tx, userId, null, ne(audio.id, n.audioId ?? ""))) + a.size > env.maxUserBytes) throw new HttpError(413, "quota");
    await tx.insert(audio).values({ id, userId, noteId, mime: a.mime, size: a.size, createdAt: Date.now() });
    return { have: [] };
  });
}

const chunkSize = (size: number, i: number) => Math.min(CHUNK, size - i * CHUNK);

async function ownAudio(db: Db, userId: string, id: string) {
  const [a] = await db.select().from(audio).where(and(eq(audio.id, id), eq(audio.userId, userId)));
  if (!a) throw new HttpError(404, "not-found");
  return a;
}

export async function putChunk(userId: string, id: string, i: number, data: Buffer) {
  const db = await database(), a = await ownAudio(db, userId, id);
  if (!Number.isInteger(i) || i < 0 || i * CHUNK >= a.size || data.length !== chunkSize(a.size, i)) throw new HttpError(400, "invalid");
  await db.insert(audioChunk).values({ audioId: id, i, data }).onConflictDoUpdate({ target: [audioChunk.audioId, audioChunk.i], set: { data } });
}

/** Ties a complete upload to its note. The audio it had before is deleted. */
export async function finishAudio(userId: string, id: string): Promise<{ rev: number; before: number }> {
  const db = await database(), a = await ownAudio(db, userId, id);
  return db.transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: sql<number>`count(*)` }).from(audioChunk).where(eq(audioChunk.audioId, id));
    if (n !== Math.ceil(a.size / CHUNK)) throw new HttpError(409, "conflict");
    const [cur] = await tx.select({ rev: note.rev }).from(note).where(and(mine(userId, a.noteId), eq(note.deleted, false)));
    if (!cur) throw new HttpError(404, "not-found");
    const rev = await nextRev(tx, userId);
    await tx.update(note).set({ audioId: id, rev }).where(mine(userId, a.noteId));
    await dropAudio(tx, userId, a.noteId, id);
    return { rev, before: cur.rev };
  });
}

/** The audio, or the part a player asks for. */
export async function readAudio(userId: string, id: string, range: string | null): Promise<Response> {
  const db = await database(), a = await ownAudio(db, userId, id);
  const headers: Record<string, string> = {
    "content-type": a.mime, "accept-ranges": "bytes", "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff",
  };
  let from = 0, to = a.size - 1, status = 200;
  const m = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    if (m[1]) { from = +m[1]; if (m[2]) to = Math.min(to, +m[2]); } else from = Math.max(0, a.size - +m[2]);
    if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${a.size}` } });
    status = 206;
    headers["content-range"] = `bytes ${from}-${to}/${a.size}`;
  }
  headers["content-length"] = String(to - from + 1);
  let i = Math.floor(from / CHUNK);
  const body = new ReadableStream<Uint8Array>({
    async pull(c) {
      if (i * CHUNK > to) return c.close();
      const [r] = await db.select({ data: audioChunk.data }).from(audioChunk).where(and(eq(audioChunk.audioId, id), eq(audioChunk.i, i)));
      if (!r) return c.error(new Error(`audio ${id}: piece ${i} is missing`));
      c.enqueue(new Uint8Array(r.data.subarray(Math.max(0, from - i * CHUNK), to + 1 - i * CHUNK)));
      i++;
    },
  });
  return new Response(body, { status, headers });
}

/** The one person of a copy without accounts. */
export const LOCAL = "local";
let local: Promise<unknown> | undefined;
export const localUser = () => (local ??= (async () => {
  const now = new Date();
  await (await database()).insert(user).values({ id: LOCAL, name: "", email: "local@localhost", createdAt: now, updatedAt: now }).onConflictDoNothing();
})().catch((e) => { local = undefined; throw e; }));

/** A copy that starts to have accounts: the notes it had go to `userId`, after the ones they already have. */
export async function adoptLocal(userId: string) {
  const db = await database();
  await db.transaction(async (tx) => {
    const [first] = await tx.select({ id: note.id }).from(note).where(eq(note.userId, LOCAL)).limit(1);
    if (!first) return;
    const last = (await nextRev(tx, userId)) - 1, theirs = tx.select({ id: note.id }).from(note).where(eq(note.userId, userId));
    const moving = (await tx.select({ id: note.id }).from(note).where(and(eq(note.userId, LOCAL), notInArray(note.id, theirs)))).map((n) => n.id);
    for (let i = 0; i < moving.length; i += 500) {
      const ids = moving.slice(i, i + 500);
      await tx.update(note).set({ userId, rev: sql`${note.rev} + ${last}` }).where(and(eq(note.userId, LOCAL), inArray(note.id, ids)));
      await tx.update(audio).set({ userId }).where(and(eq(audio.userId, LOCAL), inArray(audio.noteId, ids)));
    }
  });
}

/** Explicit, so it does not depend on the server enforcing foreign keys. */
export async function deleteEverything(userId: string) {
  const db = await database();
  await db.transaction(async (tx) => {
    await tx.delete(audioChunk).where(inArray(audioChunk.audioId, tx.select({ id: audio.id }).from(audio).where(eq(audio.userId, userId))));
    for (const t of [audio, note, aiUse]) await tx.delete(t).where(eq(t.userId, userId));
  });
}
