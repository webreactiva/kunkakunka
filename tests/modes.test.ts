import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const keep = { ...process.env };
beforeEach(() => { vi.resetModules(); for (const k of ["MODE", "REGISTRATION", "BASE_URL", "MAX_USER_MB", "MAX_AUDIO_MB", "AI_DAILY_TOKENS", "AI_DAILY_TOKENS_ALL"]) delete process.env[k]; process.env.DATABASE_URL = `file:${mkdtempSync(join(tmpdir(), "kunka-"))}/t.db`; });
afterEach(() => { process.env = { ...keep }; });
const env = async (e: Record<string, string>) => { Object.assign(process.env, e); return (await import("../src/server/env.ts")).env; };

it("just installed, it has no accounts and no limits", async () => {
  expect(await env({})).toMatchObject({ mode: "local", open: false, maxUserBytes: Infinity, maxAudioBytes: Infinity, ai: { perDay: 20_000, perDayAll: Infinity } });
});
it("with a public address and no MODE, nobody comes in without signing in", async () => {
  expect(await env({ BASE_URL: "https://notes.example.com" })).toMatchObject({ mode: "private", open: false });
});
it("the limits belong to the demo, and registration is open only if it says so", async () => {
  expect(await env({ MODE: "demo" })).toMatchObject({ mode: "demo", open: false, maxUserBytes: 1e9, maxAudioBytes: 1e8 });
  vi.resetModules();
  expect(await env({ MODE: "private", REGISTRATION: "open" })).toMatchObject({ open: false });
});
it("a MODE that does not exist stops the start", async () => { await expect(env({ MODE: "privat" })).rejects.toThrow("MODE"); });

it("the notes made without accounts go to the administrator, after their own", async () => {
  process.env.MODE = "private";
  const N = await import("../src/server/notes.ts"), { database } = await import("../src/server/db.ts"), { user } = await import("../src/server/schema.ts");
  const note = (title: string) => ({ baseRev: 0, note: { title, createdAt: 1, updatedAt: 2, duration: 1, lang: null, peaks: [], paragraphs: null } });
  const now = new Date();
  await N.localUser();
  await (await database()).insert(user).values({ id: "boss", name: "", email: "boss@example.com", createdAt: now, updatedAt: now });
  await N.putNote("boss", "note-same", note("mine"));
  await N.putNote(N.LOCAL, "note-same", note("other"));
  await N.putNote(N.LOCAL, "note-0002", note("two"));
  await N.startAudio(N.LOCAL, "note-0002", { id: "audio-0002", mime: "audio/webm", size: 3 });
  await N.putChunk(N.LOCAL, "audio-0002", 0, Buffer.from("abc"));
  await N.finishAudio(N.LOCAL, "audio-0002");
  await N.adoptLocal("boss");
  await N.adoptLocal("boss");
  const { notes } = await N.changesSince("boss", 0);
  expect(notes.map((n) => "title" in n && n.title)).toEqual(["mine", "two"]);
  expect(await (await N.readAudio("boss", "audio-0002", null)).text()).toBe("abc");
});
