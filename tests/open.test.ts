// What stands between a copy where anyone can make an account and whoever wants to abuse it
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

Object.assign(process.env, {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? `file:${mkdtempSync(join(tmpdir(), "kunka-"))}/t.db`, MODE: "demo", REGISTRATION: "open", BASE_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "only-for-tests-only-for-tests-only", ADMIN_EMAILS: "admin@example.com", SMTP_URL: "", AI_API_KEY: "x", AI_DAILY_TOKENS: "6000", AI_DAILY_TOKENS_ALL: "9000",
});
const { ask } = await import("../src/server/access.ts");
const { correct } = await import("../src/server/correct.ts");
const { database } = await import("../src/server/db.ts");
const { aiUse, user } = await import("../src/server/schema.ts");
const { MAIL_LOCALES } = await import("../src/server/mail.ts");
const { LOCALES } = await import("../src/i18n/index.ts");

const mails: string[] = [];
let ip = 0;
/** They leave after the answer. A little longer, in case there is one too many. */
const sent = async (n: number) => { await vi.waitFor(() => expect(mails.length).toBeGreaterThanOrEqual(n), 5000); await new Promise((ok) => setTimeout(ok, 100)); expect(mails).toHaveLength(n); };
const want = (email: string, from = `10.0.0.${ip++}`) => ask({ email, message: "", locale: "en" }, from);
beforeAll(async () => {
  const now = new Date();
  await (await database()).insert(user).values(["a", "b", "c", "old"].map((id) => ({ id, name: "", email: `${id}@example.com`, createdAt: now, updatedAt: now })));
});
beforeEach(() => {
  mails.length = 0;
  // Without SMTP_URL, the links go to the log
  for (const k of ["log", "warn", "info"] as const) vi.spyOn(console, k).mockImplementation((...a) => { const to = a.join(" ").match(/link for (\S+):/); if (to) mails.push(to[1]); });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("sends three links an hour to the same address, whoever asks, and answers the same", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-01-01T10:05:00Z") });
  for (let i = 0; i < 6; i++) await want("old@example.com");
  await sent(3);
  // Another address is not affected, and the next hour it can again
  await want("a@example.com");
  await sent(4);
  vi.setSystemTime(new Date("2030-01-01T11:00:00Z"));
  await want("old@example.com");
  await sent(5);
});

it("a connection can ask five times a day", async () => {
  for (let i = 0; i < 5; i++) await want(`n${i}@example.com`, "10.9.9.9");
  await sent(5);
  await expect(want("n6@example.com", "10.9.9.9")).rejects.toMatchObject({ status: 429 });
});

it("sends 200 links a day to people who are not here yet, and those who are go on", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-02-01T10:00:00Z") });
  for (let i = 0; i < 205; i++) await want(`someone${i}@example.com`, `10.1.${i}.1`);
  await sent(200);
  await want("old@example.com"); await want("admin@example.com");
  await sent(202);
  expect(mails.slice(200).sort((a, b) => b.localeCompare(a))).toEqual(["old@example.com", "admin@example.com"]);
  vi.setSystemTime(new Date("2030-02-02T00:01:00Z"));
  await want("someone204@example.com");
  await sent(203);
});

it("the AI has a limit for everyone together, also when they ask at once", async () => {
  let calls = 0;
  vi.stubGlobal("fetch", async () => {
    calls++;
    const chunk = (x: object) => `data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk", created: 1, model: "x", ...x })}\n\n`;
    return new Response(
      chunk({ choices: [{ index: 0, delta: { role: "assistant", content: '{"edits":[]}' } }] }) + chunk({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })
      + chunk({ choices: [], usage: { prompt_tokens: 3900, completion_tokens: 100, total_tokens: 4000 } }) + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
  });
  const go = (u: string) => correct(u, { paragraphs: ["palabra ".repeat(900)], lang: "es", glossary: "" });
  await go("a"); await go("b");
  // 8000 spent: "c" has not used any of their own, but there is not enough for everyone
  await expect(go("c")).rejects.toMatchObject({ status: 429, code: "ai-limit" });
  expect(calls).toBe(2);

  await (await database()).delete(aiUse);
  const all = await Promise.allSettled(["a", "b", "c", "a", "b", "c"].map(go));
  const total = (await (await database()).select().from(aiUse)).reduce((n, r) => n + r.n, 0);
  expect(total).toBeLessThanOrEqual(12_000);
  expect(all.filter((r) => r.status === "fulfilled").length).toBeGreaterThan(0);
  expect(all.filter((r) => r.status === "rejected").every((r) => (r as PromiseRejectedResult).reason.code === "ai-limit")).toBe(true);
  // They are taken before asking: only the answers can go over
  expect(all.filter((r) => r.status === "fulfilled").length).toBeLessThanOrEqual(3);
});

it("the emails are in the languages of the app", () => { expect([...MAIL_LOCALES]).toEqual(Object.keys(LOCALES)); });
