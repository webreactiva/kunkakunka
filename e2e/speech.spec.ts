import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const FAKE = "e2e/fake-engine.js", SPEECH = "e2e/speech.wav";
const address = () => `203.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
test.use({ serviceWorkers: "block" });
test.beforeEach(({ context }) => context.setExtraHTTPHeaders({ "x-forwarded-for": address() }));

/** The app as it is, with one more engine. */
async function withFake(page: Page) {
  await page.addInitScript({ path: FAKE });
  await page.route(/(engine|live)\.worker/, async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: `${readFileSync(FAKE, "utf8")};${await res.text()}` });
  });
  await page.route("**/asr/fake-1/word.bin", (r) => r.fulfill({ body: "heard", contentType: "application/octet-stream" }));
}
const open = async (page: Page) => {
  await page.goto("/");
  await page.locator("input[type=file]").first().setInputFiles(SPEECH);
  await expect(page).toHaveURL(/\/n\//);
};
/** The caches with some file of a model. */
const kept = (page: Page) => page.evaluate(async () => {
  const out: string[] = [];
  for (const k of await caches.keys()) if (k.startsWith("asr-") && (await (await caches.open(k)).keys()).length) out.push(k);
  return out.sort();
});

test("with one model there is nothing to choose", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.locator("main").getByRole("button", { name: "Download the model" })).toBeVisible();
  await expect(page.getByLabel(/^Model/)).toHaveCount(0);
});

test("another engine can be chosen, and does the whole work", async ({ page }) => {
  await withFake(page);
  const main = page.locator("main"), model = page.getByLabel(/^Model/), here = page.getByText("It is on this device");
  await page.goto("/settings");
  await expect(model).toHaveValue("tinyasr");
  await expect(model.locator("option")).toHaveText([/^tinyasr: English, Spanish, Italian, Portuguese \(\d+ MB\)$/, "Fake: French, Spanish (0 MB)"]);
  await main.getByRole("button", { name: "Download the model" }).click();
  await expect(here).toBeVisible({ timeout: 30_000 });

  await test.step("it is downloaded apart, and the choice stays", async () => {
    await model.selectOption("fake");
    await expect(page.getByText("This model does not write while you record.")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Show the text while recording" })).toHaveCount(0);
    await main.getByRole("button", { name: "Download the model" }).click();
    await expect(here).toBeVisible();
    expect(await kept(page)).toEqual(["asr-39021c53", "asr-fake-1"]);
    await page.reload();
    await expect(model).toHaveValue("fake");
    await expect(here).toBeVisible();
  });
  await test.step("it transcribes, in windows of its own", async () => {
    await open(page);
    // 11 s of audio. The app is in English, which it does not speak: the first of its languages
    await expect(page.locator(".transcript .block")).toHaveText([/heard fr 4\.0/, /heard fr 4\.0/, /heard fr 3\.0/], { timeout: 20_000 });
    await expect(page.locator(".note .meta")).toContainText("French");
  });
  await test.step("the language is asked for, and remembered", async () => {
    page.once("dialog", (d) => d.accept());
    await page.locator("summary").click();
    await page.getByRole("button", { name: "Transcribe again" }).click();
    const lang = page.getByLabel("Spoken language");
    await expect(lang.locator("option")).toHaveText(["French", "Spanish"]);
    await lang.selectOption("es");
    await page.getByRole("button", { name: "Transcribe", exact: true }).click();
    await expect(page.locator(".transcript")).toContainText("heard es 4.0", { timeout: 20_000 });
    // The second transcription is thanked
    await page.getByRole("dialog", { name: "Thank you for using it" }).getByRole("button", { name: "Close" }).click();
  });
  await test.step("recording works, without the live text", async () => {
    await page.getByRole("button", { name: "Record" }).click();
    await expect(page.getByRole("timer")).toHaveText("0:02");
    await expect(page.getByRole("region", { name: "Draft of the text" })).toHaveCount(0);
    await page.getByRole("button", { name: "Finish" }).click();
    // One window: it is the new note, and not the one before
    await expect(page.locator(".transcript .block")).toHaveText([/heard es [23]\.\d/], { timeout: 20_000 });
  });
  await test.step("deleting it leaves the other one, ready to use", async () => {
    await page.goto("/about");
    await expect(page.getByRole("link", { name: "Fake" })).toHaveAttribute("href", "https://example.com/fake");
    await page.goto("/settings");
    await page.getByRole("button", { name: "Delete the speech model" }).click();
    await expect(main.getByRole("button", { name: "Download the model" })).toBeVisible();
    expect(await kept(page)).toEqual(["asr-39021c53"]);
    await model.selectOption("tinyasr");
    await expect(here).toBeVisible();
    await page.goto("/about");
    await expect(page.getByText("It understands English, Spanish, Italian, and Portuguese")).toBeVisible();
  });
});
