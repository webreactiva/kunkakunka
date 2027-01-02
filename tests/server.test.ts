import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import notes from "../contract/cases/note.json" with { type: "json" };
import { CHUNK, type NoteData } from "../shared/api.ts";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? `file:${mkdtempSync(join(tmpdir(), "kunka-"))}/t.db`;
process.env.MODE = "demo"; process.env.MAX_USER_MB = "3"; process.env.MAX_AUDIO_MB = "2"; process.env.AI_API_KEY = "x"; process.env.AI_DAILY_TOKENS = "12000"; process.env.BASE_URL = "http://localhost:3000"; process.env.ADMIN_EMAILS = "Admin@example.com";
const N = await import("../src/server/notes.ts");
const { correct } = await import("../src/server/correct.ts");
const { database } = await import("../src/server/db.ts");
const { ask, decide, mayEnter, people } = await import("../src/server/access.ts");
const { clientIp, demoLeft, takeDemo } = await import("../src/server/limits.ts");
const { user, aiUse, audioChunk, note, dailyUse } = await import("../src/server/schema.ts");

const data = (title: string): NoteData => ({ title, createdAt: 1, updatedAt: 2, duration: 3.5, lang: "es", peaks: [1, 2], paragraphs: [[["hola", 0, 1]]] });
const A = "user-a", B = "user-b", id = (n: number) => `note-0000-${n}`;
beforeAll(async () => {
  const db = await database(), now = new Date();
  await db.insert(user).values([A, B].map((u) => ({ id: u, name: "", email: `${u}@example.com`, createdAt: now, updatedAt: now })));
});
const status = (s: number) => expect.objectContaining({ status: s });
const send = async (u: string, n: string, a: string, bytes: Buffer) => {
  await N.startAudio(u, n, { id: a, mime: "audio/webm", size: bytes.length });
  for (let i = 0; i * CHUNK < bytes.length; i++) await N.putChunk(u, a, i, bytes.subarray(i * CHUNK, (i + 1) * CHUNK));
  return N.finishAudio(u, a);
};

describe("notes", () => {
  it("saves, sends only what changed and keeps each user apart", async () => {
    expect(await N.putNote(A, id(1), { baseRev: 0, note: data("uno") })).toEqual({ rev: 1 });
    expect(await N.putNote(A, id(2), { baseRev: 0, note: data("dos") })).toEqual({ rev: 2 });
    const all = await N.changesSince(A, 0);
    expect(all.notes.map((n) => n.id)).toEqual([id(1), id(2)]);
    expect(all.notes[0]).toMatchObject({ ...data("uno"), rev: 1, audio: null });
    expect((await N.changesSince(A, 1)).notes).toHaveLength(1);
    expect((await N.changesSince(B, 0)).notes).toEqual([]);
  });
  it("takes the notes of every app, and gives them back as they came", async () => {
    const U = "user-notes";
    await (await database()).insert(user).values({ id: U, name: "", email: "notes@example.com", createdAt: new Date(), updatedAt: new Date() });
    for (const [i, n] of notes.entries()) await N.putNote(U, id(i), { baseRev: 0, note: n as NoteData });
    expect((await N.changesSince(U, 0)).notes.map(({ id: _, rev: __, ...n }) => n)).toEqual(notes.map((n) => ({ ...n, deleted: false, audio: null })));
    await N.deleteEverything(U);
  });
  it("does not overwrite a version the device has not seen", async () => {
    await N.putNote(A, id(1), { baseRev: 1, note: data("uno, desde el móvil") });
    expect(await N.putNote(A, id(1), { baseRev: 1, note: data("uno, desde el portátil") })).toMatchObject({ conflict: { title: "uno, desde el móvil" } });
  });
  it("the same id in another account is another note", async () => {
    await N.putNote(B, id(1), { baseRev: 0, note: data("de B") });
    expect((await N.changesSince(A, 0)).notes.map((n) => "title" in n && n.title)).not.toContain("de B");
  });
  it("gives a different version to each of many writes at once", async () => {
    const r = await Promise.all(Array.from({ length: 25 }, (_, i) => N.putNote(B, id(100 + i), { baseRev: 0, note: data(`${i}`) })));
    expect(new Set(r.map((x) => "rev" in x && x.rev)).size).toBe(25);
    const p1 = await N.changesSince(B, 0), p2 = await N.changesSince(B, p1.cursor);
    expect([p1.more, p1.notes.length + p2.notes.length, p2.more]).toEqual([true, 26, false]);
  });
  it("rejects what is not a note", async () => {
    await expect(N.putNote(A, id(3), { baseRev: 0, note: { ...data("x"), paragraphs: [[["hola", "0", 1]]] as never } })).rejects.toEqual(status(400));
    expect(() => N.checkId("../x")).toThrow();
  });
});

describe("audio", () => {
  const bytes = Buffer.alloc(CHUNK * 2 + 1000, 0).map((_, i) => i % 251) as Buffer;
  const read = async (range: string | null) => { const r = await N.readAudio(A, "audio-0001", range); return { r, body: Buffer.from(await r.arrayBuffer()) }; };
  it("goes up in pieces and comes down whole or in ranges", async () => {
    await send(A, id(1), "audio-0001", bytes);
    expect((await read(null)).body.equals(bytes)).toBe(true);
    const mid = await read(`bytes=${CHUNK - 5}-${CHUNK + 4}`);
    expect(mid.r.status).toBe(206);
    expect(mid.r.headers.get("content-range")).toBe(`bytes ${CHUNK - 5}-${CHUNK + 4}/${bytes.length}`);
    expect(mid.body.equals(bytes.subarray(CHUNK - 5, CHUNK + 5))).toBe(true);
    expect((await read("bytes=-10")).body.equals(bytes.subarray(-10))).toBe(true);
    expect((await read(`bytes=${bytes.length}-`)).r.status).toBe(416);
  });
  it("goes on where it was cut and does not finish half way", async () => {
    const a = { id: "audio-0002", mime: "audio/webm", size: bytes.length };
    await N.startAudio(A, id(2), a);
    await N.putChunk(A, a.id, 1, bytes.subarray(CHUNK, 2 * CHUNK));
    expect(await N.startAudio(A, id(2), a)).toEqual({ have: [1] });
    await expect(N.finishAudio(A, a.id)).rejects.toEqual(status(409));
    await expect(N.putChunk(A, a.id, 0, bytes.subarray(0, 10))).rejects.toEqual(status(400));
  });
  it("is only for its owner, and has limits", async () => {
    await expect(N.readAudio(B, "audio-0001", null)).rejects.toEqual(status(404));
    await expect(N.putChunk(B, "audio-0001", 0, bytes.subarray(0, CHUNK))).rejects.toEqual(status(404));
    await expect(N.startAudio(A, id(1), { id: "audio-0003", mime: "audio/webm", size: 2.1e6 })).rejects.toEqual(status(413));
    await expect(N.startAudio(A, id(1), { id: "audio-0004", mime: "text/html", size: 10 })).rejects.toEqual(status(400));
    await N.startAudio(A, id(1), { id: "audio-0005", mime: "audio/webm", size: 1.9e6 });
    await N.putNote(A, id(4), { baseRev: 0, note: data("x") });
    // Neither with many unfinished uploads for the same note
    await expect(N.startAudio(A, id(1), { id: "audio-0007", mime: "audio/webm", size: 1.9e6 })).rejects.toMatchObject({ code: "quota" });
    await expect(N.startAudio(A, id(4), { id: "audio-0006", mime: "audio/webm", size: 1.9e6 })).rejects.toMatchObject({ code: "quota" });
  });
  it("disappears with its note, which leaves a mark", async () => {
    const { rev } = await N.deleteNote(A, id(1));
    expect((await N.changesSince(A, rev - 1)).notes).toEqual([{ id: id(1), rev, deleted: true }]);
    await expect(N.readAudio(A, "audio-0001", null)).rejects.toEqual(status(404));
  });
});

it("the text counts too, and comes down in pages that are not huge", async () => {
  const C = "user-c", now = new Date(), long = (n: number): NoteData => ({ ...data("larga"), paragraphs: [[["x".repeat(n), 0, 1]]] });
  await (await database()).insert(user).values({ id: C, name: "", email: "c@example.com", createdAt: now, updatedAt: now });
  await N.putNote(C, id(1), { baseRev: 0, note: long(1.4e6) });
  await N.putNote(C, id(2), { baseRev: 0, note: long(1.4e6) });
  await expect(N.putNote(C, id(3), { baseRev: 0, note: long(1.4e6) })).rejects.toMatchObject({ code: "quota" });
  // Changing one does not count it twice
  expect(await N.putNote(C, id(2), { baseRev: 2, note: long(1.4e6) })).toEqual({ rev: 3 });
  expect(await N.changesSince(C, 0)).toMatchObject({ more: false, last: 3, cursor: 3 });
  await N.deleteEverything(C);
});

describe("AI", () => {
  it("asks in batches, returns the edits and stops at the tokens of the day", async () => {
    const bodies: string[] = [];
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      const text = JSON.parse(String(init.body)).messages[1].content as string;
      bodies.push(text);
      const p = Number(text.match(/\[(\d+)\]/)![1]);
      const content = JSON.stringify({ edits: [{ p, from: "a", to: "b", extra: 1 }] });
      const chunk = (choice: object) => `data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk", created: 1, model: "x", choices: [{ index: 0, finish_reason: null, delta: {}, ...choice }] })}\n\n`;
      return new Response(chunk({ delta: { role: "assistant", content } }) + chunk({ finish_reason: "stop" }) + `data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk", created: 1, model: "x", choices: [], usage: { prompt_tokens: 2500, completion_tokens: 100, total_tokens: 2600 } })}\n\n` + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
    });
    const paragraphs = Array.from({ length: 4 }, () => "palabra ".repeat(700));
    const r = await correct(A, { paragraphs, lang: "es", glossary: "Claude" });
    expect(bodies).toHaveLength(4);
    expect(bodies[0]).toContain("Claude");
    expect(r.edits).toEqual([0, 1, 2, 3].map((p) => ({ p, from: "a", to: "b" })));
    // What the service says, not what was guessed: 4 × 2600
    expect(await (await database()).select({ n: aiUse.n }).from(aiUse)).toEqual([{ n: 10_400 }]);
    await expect(correct(A, { paragraphs, lang: "es", glossary: "" })).rejects.toMatchObject({ status: 429, code: "ai-limit" });
    await expect(correct(B, { paragraphs: Array(9).fill(paragraphs[0]), lang: "es", glossary: "" })).rejects.toMatchObject({ code: "ai-long" });
    expect(bodies).toHaveLength(4);
    // A service that does not answer costs nothing
    vi.stubGlobal("fetch", async () => new Response("no", { status: 400 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(correct(B, { paragraphs: ["x"], lang: null, glossary: "" })).rejects.toMatchObject({ code: "ai-failed" });
    expect((await (await database()).select().from(aiUse)).find((r) => r.userId === B)?.n).toBe(0);
    vi.mocked(console.error).mockRestore();
    vi.unstubAllGlobals();
  });
});

describe("without an account", () => {
  const from = (ip: string) => clientIp(new Request("http://x", { headers: { "x-kunka-ip": ip } }));
  it("counts the demo by address, and does not store it", async () => {
    for (const left of [2, 1, 0]) expect(await takeDemo("203.0.113.7")).toEqual({ minutes: 15, perDay: 3, left });
    await expect(takeDemo("203.0.113.7")).rejects.toEqual(status(429));
    expect((await demoLeft("203.0.113.7")).left).toBe(0);
    expect((await demoLeft("203.0.113.8")).left).toBe(3);
    expect(JSON.stringify(await (await database()).select().from(dailyUse))).not.toContain("203.0");
  });
  it("starts again the next day, and forgets the one before", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 86_400_000 });
    expect((await takeDemo("203.0.113.7")).left).toBe(2);
    expect(await (await database()).$count(dailyUse)).toBe(1);
    vi.useRealTimers();
  });
  it("a home with IPv6 is one address", () => {
    expect(from("2001:db8:1:2:aaaa::1")).toBe(from("2001:db8:1:2:bbbb:cccc:dddd:2"));
    expect(from("2001:db8::1")).toBe("2001:db8:0:0");
    expect(from("2001:db8:1:3::1")).not.toBe(from("2001:db8:1:2::1"));
  });
  it("asking gives no access: an administrator does, and takes it away", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {}), e = "leo@example.com";
    await ask({ email: e, locale: "es", message: "clases" }, "203.0.113.9");
    await vi.waitFor(async () => expect(await people()).toMatchObject([{ email: e, status: "asked", message: "clases", entered: false }]));
    expect([await mayEnter(e), await mayEnter("admin@example.com"), await mayEnter("x@example.com")]).toEqual([false, true, false]);
    await decide({ email: e, do: "invite" });
    expect(await mayEnter(e)).toBe(true);
    expect(log.mock.calls.flat().join()).toContain(`${e}: http://localhost:3000/signin?token=`);
    await expect(decide({ email: e, do: "forget" })).rejects.toEqual(status(409));
    await decide({ email: e, do: "close" });
    expect(await mayEnter(e)).toBe(false);
    for (let i = 0; i < 4; i++) await ask({ email: e, locale: "es", message: "" }, "203.0.113.9");
    await expect(ask({ email: e, locale: "es", message: "" }, "203.0.113.9")).rejects.toEqual(status(429));
    expect((await people())[0].status).toBe("out");
    await decide({ email: e, do: "forget" });
    expect(await people()).toEqual([]);
    log.mockRestore();
  });
});

it("deleting the account leaves nothing behind", async () => {
  for (const u of [A, B]) await N.deleteEverything(u);
  const db = await database();
  expect(await db.$count(note)).toBe(0);
  expect(await db.$count(audioChunk)).toBe(0);
});
