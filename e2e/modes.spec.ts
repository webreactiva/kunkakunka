// The ways of using it: MODE and REGISTRATION. The demo with a closed beta is the one of app.spec.ts
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const at = (i: number) => `http://localhost:${+(process.env.E2E_PORT ?? 3199) + i}`;
const LOCAL = at(1), PRIVATE = at(2), OPEN = at(3), SPEECH = "e2e/speech.wav";
const errors = (p: Page) => { const all: string[] = []; p.on("pageerror", (e) => all.push(e.message)); return all; };
const write = async (p: Page) => {
  await p.locator("input[type=file]").first().setInputFiles(SPEECH);
  await p.getByRole("button", { name: /^(Download and transcribe|Transcribe)$/ }).click();
  await expect(p.locator(".transcript")).toContainText("your country", { timeout: 40_000 });
};
async function enter(p: Page, name: string, email: string) {
  const all = () => readFileSync(`test-results/${name}/log.txt`, "utf8").split("\n").filter((l) => l.includes(` ${email}: `)), before = all().length;
  await p.getByLabel("Email").fill(email);
  await p.getByRole("button", { name: "Send me a link" }).click();
  // Each link works once: not the one of another test
  await expect.poll(() => all().length).toBeGreaterThan(before);
  await p.goto(all().at(-1)!.match(/http\S+/)![0]);
}

test("just installed: no account, no limits, and the notes are on the server for the other browsers", async ({ page, browser }) => {
  const wrong = errors(page);
  await page.goto(LOCAL);
  await expect(page.getByRole("heading", { name: "No notes yet" })).toBeVisible();
  await expect(page.getByText(/demo|sign in|ask for access/i)).toHaveCount(0);
  await write(page);
  await expect(page.locator(".sync")).toContainText("Everything is saved on the server", { timeout: 15_000 });
  await page.goto(`${LOCAL}/settings`);
  await expect(page.getByText("This copy has no accounts and no limits.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);

  const other = await (await browser.newContext()).newPage();
  await other.goto(LOCAL);
  await other.locator(".list a").first().click();
  await expect(other.locator(".transcript")).toContainText("your country");
  await expect.poll(() => other.locator("audio").evaluate((a: HTMLAudioElement) => a.duration)).toBeGreaterThan(10);
  expect(wrong).toEqual([]);
});

test("without accounts, only this network and its own pages are answered", async ({ request }) => {
  const get = async (headers: Record<string, string>) => (await request.get(`${LOCAL}/api/sync`, { headers })).status();
  expect(await get({})).toBe(200);
  expect(await get({ "x-forwarded-for": "192.168.1.20" })).toBe(200);
  expect(await get({ "x-forwarded-for": "203.0.113.5" })).toBe(403);
  expect(await get({ host: "evil.example" })).toBe(403);
  expect(await get({ origin: "https://evil.example" })).toBe(403);
  expect(await get({ origin: "null" })).toBe(403);
  expect(await get({ "sec-fetch-site": "cross-site" })).toBe(403);
  for (const p of ["admin", "auth/get-session"]) expect((await request.get(`${LOCAL}/api/${p}`)).status()).toBe(404);
  for (const p of ["access", "demo"]) expect((await request.post(`${LOCAL}/api/${p}`, { data: {} })).status()).toBe(404);
});

test("private: nothing without signing in, and everything after", async ({ page, request }) => {
  await page.goto(PRIVATE);
  await expect(page.getByText("This copy is private.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record" })).toHaveCount(0);
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await page.goto(`${PRIVATE}/settings`);
  await expect(page.getByText("This copy is private.")).toBeVisible();
  expect((await request.get(`${PRIVATE}/api/sync`)).status()).toBe(401);
  expect((await request.post(`${PRIVATE}/api/demo`)).status()).toBe(403);

  await enter(page, "private", "admin@example.com");
  await expect(page.getByRole("button", { name: "Record" })).toBeVisible();
  await expect(page.getByText(/demo/i)).toHaveCount(0);
  await write(page);
  await expect(page.locator(".sync")).toContainText("saved to your account", { timeout: 15_000 });
  // Someone nobody invited hears the same and gets no link. The log tells whoever runs it, in case it was a mistake of theirs
  expect((await request.post(`${PRIVATE}/api/access`, { data: { email: "stranger@example.com", locale: "en" } })).status()).toBe(200);
  await page.goto(`${PRIVATE}/admin`);
  await expect(page.getByRole("heading", { name: "With access" })).toBeVisible();
  await expect(page.getByText("stranger@example.com")).toHaveCount(0);
  const log = readFileSync("test-results/private/log.txt", "utf8");
  expect(log).toContain("stranger@example.com asked for a link and has no access");
  expect(log).not.toContain("link for stranger@example.com");
});

test("private: whoever opens a file while still signing in stays in its note", async ({ page }) => {
  // The notes of the account are slow to come
  let go = () => {};
  const wait = new Promise<void>((ok) => { go = ok; });
  await page.route(/\/api\/sync/, async (r) => { await wait; await r.continue(); });
  await page.goto(PRIVATE);
  await enter(page, "private", "admin@example.com");
  await expect(page.getByRole("button", { name: "Record" })).toBeVisible();
  await page.locator("input[type=file]").first().setInputFiles(SPEECH);
  await expect(page).toHaveURL(/\/n\//);
  go();
  await expect(page.locator(".sync")).toContainText("saved to your account", { timeout: 15_000 });
  await expect(page).toHaveURL(/\/n\//);
});

test("private: signing out warns of an audio that is not in the account yet", async ({ page }) => {
  await page.goto(PRIVATE);
  await enter(page, "private", "admin@example.com");
  // It never ends being prepared
  await page.route(/engine\.worker/, () => {});
  await page.locator("input[type=file]").first().setInputFiles(SPEECH);
  await expect(page).toHaveURL(/\/n\//);
  await expect(page.locator(".sync")).toContainText("waiting to be saved");
  await page.getByRole("link", { name: "Settings" }).click();
  let said = "";
  page.once("dialog", (d) => { said = d.message(); void d.dismiss(); });
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect.poll(() => said).toContain("1 note has not been saved to your account yet and would be lost");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("open: a demo for everyone, and an account for whoever wants it", async ({ page, browser }) => {
  await page.goto(OPEN);
  await expect(page.locator(".sync")).toContainText("3 of 3 transcriptions left");
  await page.locator(".sync").getByRole("link", { name: "Sign in" }).click();
  await enter(page, "open", "new@example.com");
  await expect(page.locator(".sync")).toContainText("saved to your account");
  // The administrator sees them, and can close it
  const admin = await (await browser.newContext()).newPage();
  await admin.goto(`${OPEN}/signin`);
  await enter(admin, "open", "admin@example.com");
  await expect(admin.locator(".sync")).toContainText("saved to your account");
  await admin.goto(`${OPEN}/admin`);
  await expect(admin.getByText("new@example.com")).toBeVisible();
  expect((await admin.request.put(`${OPEN}/api/admin`, { data: { email: "new@example.com", do: "close" } })).status()).toBe(200);
  expect((await page.request.get(`${OPEN}/api/sync`)).status()).toBe(401);
});

test("after two transcriptions it says thank you, once", async ({ page }) => {
  await page.goto(LOCAL);
  await write(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto(LOCAL);
  await page.locator("input[type=file]").first().setInputFiles(SPEECH);
  const box = page.getByRole("dialog", { name: "Thank you for using it" });
  await expect(box).toBeVisible({ timeout: 40_000 });
  await expect(box.getByRole("link", { name: "Star it on GitHub" })).toHaveAttribute("href", /github\.com\/.+\/kunkakunka$/);
  await box.getByRole("button", { name: "Close" }).click();
  await page.goto(LOCAL);
  await page.locator("input[type=file]").first().setInputFiles(SPEECH);
  await expect(page.locator(".transcript")).toContainText("your country", { timeout: 40_000 });
  await expect(page.locator(".progress")).toHaveCount(0, { timeout: 20_000 });
  await expect(box).toHaveCount(0);
});

test("who made it comes first, and the project can be shared", async ({ page }) => {
  await page.goto(`${LOCAL}/about`);
  await expect(page.locator("main p").first()).toContainText("Made with love by Dani Primo, from webreactiva.com");
  await page.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined }));
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  // At home, the address would be of no use to others
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^https:\/\/github\.com\//);
  await page.getByLabel("Language of the app").selectOption("es");
  await expect(page.locator("main p").first()).toContainText("Creado con amor por Dani Primo, de webreactiva.com");
});

test("when the server changes its mode, what only this device had is not lost, and the rest is not given to someone else", async ({ page }) => {
  // The server is the same one: only its answer about how it is used changes
  let mode = "local";
  await page.route("**/api/config", async (r) => { const res = await r.fetch(), body = await res.json(); await r.fulfill({ json: { ...body, mode, open: false } }); });
  const raw = () => page.evaluate(() => new Promise<{ title: string; owner: string | null; rev: number; remote: unknown; local: { id: string } | null }[]>((ok) => {
    indexedDB.open("kunkakunka").onsuccess = (e) => { const r = (e.target as IDBOpenDBRequest).result.transaction("notes").objectStore("notes").getAll(); r.onsuccess = () => ok(r.result); };
  }));
  await page.goto(LOCAL);
  const add = (name: string) => page.locator("input[type=file]").first().setInputFiles({ name, mimeType: "audio/wav", buffer: readFileSync(SPEECH) });
  await add("saved.wav");
  await expect.poll(async () => (await raw()).find((n) => n.title === "saved")?.remote, { timeout: 15_000 }).toBeTruthy();
  await page.route(/\/api\/(notes|audio|sync)/, (r) => r.abort());
  await page.goto(LOCAL);
  await add("only-here.wav");
  await expect.poll(async () => (await raw()).some((n) => n.title === "only-here")).toBe(true);
  const before = (await raw()).find((n) => n.title === "only-here")!;
  mode = "demo";
  await page.goto(LOCAL);
  await expect(page.locator(".list li")).toHaveCount(1);
  await expect(page.locator(".list")).toContainText("only-here");
  const after = await raw();
  expect(after.find((n) => n.title === "saved")).toMatchObject({ owner: "local" });
  expect(after.find((n) => n.title === "only-here")).toMatchObject({ owner: null, rev: 0, remote: null });
  expect(after.find((n) => n.title === "only-here")!.local!.id).not.toBe(before.local!.id);
  mode = "local";
  await page.goto(LOCAL);
  await expect(page.locator(".list")).toContainText("saved");
  await expect(page.locator(".list")).toContainText("only-here");
});
