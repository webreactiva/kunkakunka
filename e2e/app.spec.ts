import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const SPEECH = "e2e/speech.wav";
const words = (p: Page) => p.locator(".transcript");
const open = async (p: Page) => {
  await p.goto("/");
  await p.locator("input[type=file]").first().setInputFiles(SPEECH);
  await expect(p).toHaveURL(/\/n\//);
};
const transcribe = async (p: Page) => {
  await p.getByRole("button", { name: /^(Download and transcribe|Transcribe)$/ }).click();
  await expect(words(p)).toContainText("your country", { timeout: 40_000 });
};
async function signIn(p: Page, email: string) {
  await p.goto("/signin");
  await p.getByLabel("Email").fill(email);
  await p.getByRole("button", { name: "Email me a link" }).click();
  await expect(p.getByText("a link is on its way")).toBeVisible();
  const link = readFileSync("test-results/server/log.txt", "utf8").split("\n").findLast((l) => l.includes(email))!.match(/http\S+/)![0];
  // As in the installed app: the link is pasted
  await p.getByLabel("Link from the email").fill(link);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(p).toHaveURL("/");
}
const saved = (p: Page) => expect(p.locator(".sync")).toContainText("Everything is saved", { timeout: 15_000 });

test("opens a file, transcribes it, corrects it and exports it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await open(page);
  await expect(page.getByText(/First, a \d+ MB download/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Download and transcribe" })).toBeEnabled();
  await transcribe(page);
  await expect(page.getByText("English")).toBeVisible();

  await test.step("a word plays from its place", async () => {
    await words(page).getByText("country", { exact: true }).first().click();
    await expect.poll(() => page.locator("audio").evaluate((a: HTMLAudioElement) => !a.paused && a.currentTime)).toBeGreaterThan(3);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
  });
  await test.step("a paragraph is corrected with the keyboard", async () => {
    const p = words(page).locator("p").first();
    await p.focus();
    await page.keyboard.press("Enter");
    const box = page.getByRole("textbox", { name: "Edit the paragraph" });
    await box.fill((await box.inputValue()).replace("Americans", "Martians"));
    await box.press("Enter");
    await expect(words(page)).toContainText("Martians");
    await expect(p).toBeFocused();
  });
  await test.step("find and replace, and undo", async () => {
    await page.getByRole("button", { name: "Find and replace" }).click();
    await page.getByLabel("Find", { exact: true }).fill("country");
    await expect(page.getByText("2 matches")).toBeVisible();
    await page.getByLabel("Replace with").fill("planet");
    await page.getByRole("button", { name: "Replace all" }).click();
    await expect(words(page)).toContainText("your planet");
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    await expect(words(page)).not.toContainText("planet");
  });
  await test.step("subtitles", async () => {
    await page.locator("summary").click();
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download .srt" }).click()]);
    expect(readFileSync(await d.path(), "utf8")).toMatch(/^1\n00:00:0\d,\d{3} --> .*\n.*Martians/);
  });
  await page.reload();
  await expect(words(page)).toContainText("Martians");
  expect(errors).toEqual([]);
});

// The promise of the product. Do not weaken it
test("offline, after the first visit, it opens and transcribes without asking the network for anything", async ({ page, context }) => {
  await open(page);
  await transcribe(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  const asked: string[] = [];
  context.on("request", (r) => { if (!r.serviceWorker() && !r.url().startsWith("blob:")) asked.push(r.url()); });
  await page.goto("/");
  await page.locator("input[type=file]").first().setInputFiles({ name: "offline.wav", mimeType: "audio/wav", buffer: readFileSync(SPEECH) });
  // With the model here, it starts by itself
  await expect(words(page)).toContainText("your country", { timeout: 40_000 });
  // The app asks for its own files (the service worker answers) and tries its API. Nothing carries the audio, nothing goes elsewhere
  const origin = new URL(page.url()).origin;
  expect(asked.filter((u) => !u.startsWith(origin))).toEqual([]);
  expect(asked.filter((u) => /\/api\/(?!config|auth\/get-session)/.test(u))).toEqual([]);
});

test("the page cannot talk to other servers", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => fetch("https://example.com", { mode: "no-cors" }).then(() => "open", () => "blocked"))).toBe("blocked");
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
});

test("records, and cancels a transcription", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByRole("timer")).toHaveText("0:05", { timeout: 10_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused")).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.locator(".player")).toBeVisible();
  // Compressed and with its real length, which MediaRecorder does not write
  await expect(page.locator(".note .meta")).toContainText("0:05");
  await page.getByRole("button", { name: /^(Download and transcribe|Transcribe)$/ }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: /^(Download and transcribe|Transcribe)$/ }).click();
  await expect(words(page)).toContainText("my fellow", { timeout: 40_000 });
});

test("a recording survives a closed tab", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByRole("timer")).toHaveText("0:05", { timeout: 10_000 });
  page.on("dialog", (d) => d.accept());
  await page.reload();
  await expect(page.getByText("has been saved as a note")).toBeVisible();
  await expect(page.locator(".list li")).toHaveCount(1);
});

test("notes and audio reach the other device, and conflicts lose nothing", async ({ page, browser }, info) => {
  const ana = `ana${info.repeatEachIndex}-${info.retry}@example.com`;
  await open(page);
  await transcribe(page);
  await signIn(page, ana);
  await saved(page);

  const other = await (await browser.newContext()).newPage();
  await signIn(other, ana);
  await other.locator(".list li a").first().click();
  await expect(words(other)).toContainText("your country");
  await words(other).getByText("country", { exact: true }).first().click();
  await expect.poll(() => other.locator("audio").evaluate((a: HTMLAudioElement) => a.src.includes("/api/audio/") && a.currentTime)).toBeGreaterThan(3);

  await test.step("both change the title without having seen each other", async () => {
    await other.context().setOffline(true);
    await other.getByLabel("Title").fill("From the laptop");
    await other.getByLabel("Title").press("Enter");
    await page.locator(".list li a").first().click();
    await page.getByLabel("Title").fill("From the phone");
    await page.getByLabel("Title").press("Enter");
    await saved(page);
    await other.context().setOffline(false);
    await expect(other.locator(".list .title")).toHaveText(["From the phone", "From the laptop (copy from this device)"], { timeout: 15_000 });
    await saved(other);
  });
  await test.step("deleting reaches the other one", async () => {
    other.on("dialog", (d) => d.accept());
    await other.getByRole("link", { name: /From the phone/ }).click();
    await other.locator("summary").click();
    await other.getByRole("button", { name: "Delete note" }).click();
    await saved(other);
    await expect(async () => {
      await page.getByRole("button", { name: "Sync now" }).click();
      await expect(page.locator(".list .title")).toHaveText(["From the laptop (copy from this device)"], { timeout: 1000 });
    }).toPass({ timeout: 15_000 });
  });
  await test.step("signing out leaves the browser empty", async () => {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.locator(".list li")).toHaveCount(0);
  });
  await other.context().close();
});

test("a link works only once", async ({ page }) => {
  await signIn(page, "eva@example.com");
  const link = readFileSync("test-results/server/log.txt", "utf8").split("\n").findLast((l) => l.includes("eva@example.com"))!.match(/http\S+/)![0];
  await page.goto(link);
  await expect(page.getByRole("alert")).toContainText("expired");
});

test("without a session the API gives nothing", async ({ request }) => {
  for (const [m, u] of [["get", "/api/sync"], ["put", "/api/notes/note-0000-1"], ["get", "/api/audio/audio-0001"], ["post", "/api/correct"]] as const)
    expect((await request[m](u)).status()).toBe(401);
});

test.describe("languages", () => {
  test.use({ locale: "es-ES" });
  test("starts in English, whatever the browser speaks, and remembers Spanish once chosen", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await page.getByRole("button", { name: "Español" }).click();
    await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
    await page.getByLabel("Idioma de la aplicación").selectOption("en");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  });
});

test("keyboard: search stays in the address, and the shortcuts work", async ({ page }) => {
  await open(page);
  await transcribe(page);
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("fellow");
  await expect(page).toHaveURL(/\/n\/.+\?q=fellow/);
  await expect(page.locator(".list li")).toHaveCount(1);
  await page.keyboard.type("zz");
  await expect(page.getByText("No note says that.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Search notes")).toHaveValue("fellowzz");
  await expect(words(page)).toContainText("your country");
  await page.keyboard.press("Control+h");
  await page.getByLabel("Find", { exact: true }).fill("country");
  await page.getByLabel("Replace with").fill("planet");
  await page.keyboard.press("Enter");
  await expect(words(page)).toContainText("your planet");
  await page.keyboard.press("Escape");
  await page.locator("main").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(words(page)).not.toContainText("planet");
  await page.keyboard.press("Alt+p");
  await expect.poll(() => page.locator("audio").evaluate((a: HTMLAudioElement) => !a.paused)).toBe(true);
});
