// Nothing that was recorded is lost, and nothing goes to someone else. Each test is something that did happen once
import { cpSync, mkdirSync, openSync, readFileSync, rmSync } from "node:fs";
import { spawn, type ChildProcess } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

const at = (i: number) => `http://localhost:${+(process.env.E2E_PORT ?? 3199) + i}`;
const LOCAL = at(1), OPEN = at(3), SPEECH = "e2e/speech.wav";
test.use({ permissions: ["microphone"], serviceWorkers: "block" });
interface Row { id: string; title: string; owner: string | null; rev: number; deleted: boolean; local: { ready: boolean } | null; remote: object | null }
const rows = (p: Page) => p.evaluate(() => new Promise<Row[]>((ok) => {
  indexedDB.open("kunkakunka").onsuccess = (e) => { const d = (e.target as IDBOpenDBRequest).result, r = d.transaction("notes").objectStore("notes").getAll(); r.onsuccess = () => { d.close(); ok(r.result); }; };
}));
const add = (p: Page, name = "speech.wav") => p.locator("input[type=file]").first().setInputFiles({ name, mimeType: "audio/wav", buffer: readFileSync(SPEECH) });
/** The audio is never ready: as if the app were closed, or something came, just before. */
const stuck = (p: Page) => p.route(/engine\.worker/, () => {});
const linkFor = async (p: Page, email: string) => {
  const all = () => readFileSync("test-results/open/log.txt", "utf8").split("\n").filter((l) => l.includes(` ${email}: `)), before = all().length;
  expect((await p.request.post(`${OPEN}/api/access`, { data: { email, locale: "en" } })).status()).toBe(200);
  await expect.poll(() => all().length).toBeGreaterThan(before);
  return all().at(-1)!.match(/http\S+/)![0];
};

test("someone else's link does not take the notes of this browser", async ({ page, browser }) => {
  await page.goto(OPEN);
  await add(page, "mine.wav");
  await expect(page).toHaveURL(/\/n\//);
  await page.goto(await linkFor(page, "mallory@example.com"));
  const ask = page.getByRole("dialog", { name: "Is this you?" });
  await expect(ask).toContainText("mallory@example.com");
  await expect(ask).toContainText("There is 1 note without an account");
  // Closing the page is not an answer
  await page.goto(OPEN);
  await expect(ask).toBeVisible();
  const other = await (await browser.newContext()).newPage();
  await other.goto(await linkFor(other, "mallory@example.com"));
  await other.getByRole("button", { name: "It is me" }).click();
  await expect(other.locator(".sync")).toContainText("saved to your account");
  expect((await (await other.request.get(`${OPEN}/api/sync`)).json()).notes).toEqual([]);
  await ask.getByRole("button", { name: "It is not me, sign out" }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.locator(".list")).toContainText("mine");
  await expect(page.locator(".sync")).toContainText("Sign in");
  expect(await rows(page)).toMatchObject([{ title: "mine", owner: null }]);
});

test("an invitation can bring the notes", async ({ page }) => {
  await page.goto(OPEN);
  await add(page, "mine.wav");
  await expect(page).toHaveURL(/\/n\//);
  await page.goto(await linkFor(page, "bea@example.com"));
  await page.getByRole("button", { name: "It is me, save them in my account" }).click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await expect(page.locator("#main")).toBeFocused();
  await expect.poll(async () => (await (await page.request.get(`${OPEN}/api/sync`)).json()).notes?.[0]?.audio, { timeout: 15_000 }).toBeTruthy();
});

test("a sign-in request too big is refused", async ({ request }) => {
  expect((await request.post(`${OPEN}/api/auth/sign-out`, { data: "x".repeat(300_000) })).status()).toBe(413);
});

test("a change from elsewhere does not take away the audio that is being prepared", async ({ page, request }) => {
  await stuck(page);
  await page.goto(LOCAL);
  await add(page, "in-progress.wav");
  const mine = async () => (await rows(page)).find((n) => n.title.startsWith("in-progress"));
  await expect.poll(async () => (await mine())?.rev).toBeGreaterThan(0);
  await expect(page.locator(".sync")).toContainText("waiting to be saved");
  const { id, rev } = (await mine())!, note = { title: "in-progress, renamed", createdAt: 1, updatedAt: 2, duration: 0, lang: null, peaks: [], paragraphs: null };
  expect((await request.put(`${LOCAL}/api/notes/${id}`, { data: { baseRev: rev, note } })).status()).toBe(200);
  await page.getByRole("button", { name: "Sync now" }).click();
  await expect.poll(async () => (await mine())?.title).toBe("in-progress, renamed");
  expect((await mine())!.local).toMatchObject({ ready: false });
  // The app was closed there. When it opens again, it goes on
  await page.unroute(/engine\.worker/);
  await page.goto(LOCAL);
  await expect.poll(async () => (await mine())?.remote, { timeout: 15_000 }).toBeTruthy();
});

test("two tabs open: the audio gets to the server", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto(LOCAL); await page.goto(LOCAL);
  await expect(page.getByRole("button", { name: "Record" })).toBeVisible();
  await page.bringToFront();
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByRole("timer")).toHaveText("0:03");
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page).toHaveURL(/\/n\//);
  const id = page.url().split("/").at(-1);
  await expect.poll(async () => (await rows(page)).find((n) => n.id === id)?.remote, { timeout: 15_000 }).toBeTruthy();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
});

test("without space, it says so, keeps the recording and lets it be saved", async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      if ((window as unknown as { full: boolean }).full && ["recording", "audio"].includes(this.name)) throw new DOMException("no space", "QuotaExceededError");
      return put.apply(this, a);
    };
  });
  const full = (v: boolean) => page.evaluate((v) => { (window as unknown as { full: boolean }).full = v; }, v);
  await page.goto(LOCAL);
  await page.getByRole("button", { name: "Record" }).click();
  await full(true);
  await expect(page.getByText("This device has no space left.")).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByText("The recording is not saved.")).toBeVisible();
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  expect((await saved).suggestedFilename()).toMatch(/^kunkakunka\./);
  await full(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/n\//);
  await expect(page.locator(".note .meta")).toContainText(/0:0[1-9]/);
  await expect(page.getByRole("button", { name: "Record" })).toBeVisible();
});

test("if the recorder stops by itself, what there is becomes a note", async ({ page }) => {
  await page.addInitScript(() => {
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (...a) { (window as unknown as { rec: MediaRecorder }).rec = this; return start.apply(this, a); };
  });
  await page.goto(LOCAL);
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByRole("timer")).toHaveText("0:02");
  await page.evaluate(() => (window as unknown as { rec: MediaRecorder }).rec.stop());
  await expect(page).toHaveURL(/\/n\//);
  await expect(page.locator(".note .meta")).toContainText(/0:0[1-3]/);
});

test("where nothing can be kept, it says so", async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException("no", "SecurityError"); }; });
  await page.goto(LOCAL);
  await expect(page.getByRole("heading", { name: "This browser does not let the app keep anything" })).toBeVisible();
});

test("a new version can change the database with an old tab open", async ({ page }) => {
  await page.goto(LOCAL);
  await expect(page.getByRole("button", { name: "Record" })).toBeVisible();
  expect(await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open("kunkakunka", 2); r.onsuccess = () => { r.result.close(); ok("opened"); }; r.onblocked = () => setTimeout(() => ok("blocked"), 1000); }))).toBe("opened");
  await expect(page.getByText("The app has been updated in another tab.")).toBeVisible();
});

test("while recording, the controls are on the screen of a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(LOCAL);
  await page.getByRole("button", { name: "Record" }).click();
  const end = page.getByRole("button", { name: "Finish" });
  await expect(end).toBeInViewport({ ratio: 1 });
  await expect(end).toBeFocused();
  await expect(page.locator(".heard")).toHaveText("Recording");
  await expect(page.getByRole("timer")).toHaveText("0:01");
  await end.click();
  await expect(page.locator("#main")).toBeFocused();
  await expect(page.locator(".heard")).toHaveText("Recording finished");
});

test("finished before there is any sound, it says so", async ({ page }) => {
  // As fast as the page can: the recorder has not had time to give anything
  await page.addInitScript(() => {
    let done = false;
    new MutationObserver(() => {
      const b = document.querySelector<HTMLElement>(".dock.live .main");
      if (b && !done) { done = true; setTimeout(() => b.click()); }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(LOCAL);
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText("Nothing was recorded")).toBeVisible();
  await expect(page.locator("#main")).toBeFocused();
  await expect(page.getByRole("button", { name: "Record" })).toBeVisible();
});

test("an older copy of the server gets back what the devices have", async ({ page }) => {
  const DIR = "test-results/restore", PORT = `${+(process.env.E2E_PORT ?? 3199) + 5}`, URL = `http://localhost:${PORT}`;
  let server: ChildProcess | undefined;
  const stop = async () => { if (!server) return; const gone = new Promise((ok) => server!.once("exit", ok)); server.kill(); await gone; server = undefined; };
  const start = async () => {
    const log = openSync(`${DIR}/log.txt`, "a");
    server = spawn("node", ["serve.mjs"], { stdio: ["ignore", log, log], env: { ...process.env, MODE: "local", PORT, BASE_URL: URL, DATABASE_URL: `file:./${DIR}/data/e2e.db` } });
    await expect.poll(() => fetch(`${URL}/api/health`).then((r) => r.ok, () => false), { timeout: 15_000 }).toBe(true);
  };
  rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
  try {
    await start(); await stop();
    cpSync(`${DIR}/data`, `${DIR}/copy`, { recursive: true });
    await start();
    await page.goto(URL);
    await add(page, "after-the-copy.wav");
    const there = async () => (await (await page.request.get(`${URL}/api/sync`)).json()).notes;
    await expect.poll(async () => (await there())[0]?.audio, { timeout: 15_000 }).toBeTruthy();
    await page.goto("about:blank");
    await stop();
    rmSync(`${DIR}/data`, { recursive: true }); cpSync(`${DIR}/copy`, `${DIR}/data`, { recursive: true });
    await start();
    expect(await there()).toEqual([]);
    let asked = 0;
    page.on("request", (r) => { if (r.url().includes("/api/")) asked++; });
    await page.goto(URL);
    await expect.poll(async () => (await there())[0]?.title, { timeout: 15_000 }).toBe("after-the-copy");
    await expect(page.locator(".list li")).toHaveCount(1);
    expect(asked).toBeLessThan(30);
  } finally { await stop(); }
});

test("without connection, the model says that it is the connection", async ({ page }) => {
  // The rest of the app comes from the service worker
  await page.route(/\/asr\//, (r) => r.abort("internetdisconnected"));
  await page.goto(`${LOCAL}/settings`);
  const get = page.locator("#main").getByRole("button", { name: "Download the model" });
  await expect(get).toBeVisible();
  await get.click();
  await expect(page.getByText("The speech model could not be downloaded. Check your connection")).toBeVisible();
});

for (const [size, width, place] of [["a computer", 1280, "#main"], ["a phone", 360, "#list"]] as const) test(`on ${size}, after finding and after deleting, the focus is not lost`, async ({ page }) => {
  await page.setViewportSize({ width, height: 720 });
  await page.goto(LOCAL);
  await add(page, "to-delete.wav");
  await expect(page).toHaveURL(/\/n\//);
  await page.getByRole("button", { name: "Transcribe", exact: true }).or(page.getByRole("button", { name: "Download and transcribe" })).click();
  await expect(page.locator(".transcript")).toContainText("your country", { timeout: 40_000 });
  const find = page.getByRole("button", { name: "Find and replace" });
  await find.click();
  await page.getByLabel("Find", { exact: true }).press("Escape");
  await expect(find).toBeFocused();
  page.once("dialog", (d) => d.accept());
  await page.locator(".more summary").click();
  await page.getByRole("button", { name: "Delete note" }).click();
  await expect(page).not.toHaveURL(/\/n\//);
  await expect(page.locator(place)).toBeFocused();
});
