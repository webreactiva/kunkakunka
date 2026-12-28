// The same database and the same browser, going from a copy without accounts to one with them, and back
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, openSync, readFileSync, rmSync } from "node:fs";
import { expect, test } from "@playwright/test";

const PORT = `${+(process.env.E2E_PORT ?? 3199) + 4}`, URL = `http://localhost:${PORT}`, DIR = "test-results/switch";
let server: ChildProcess | undefined;
const stop = async () => { if (server) { const gone = new Promise((ok) => server!.once("exit", ok)); server.kill(); await gone; server = undefined; } };
async function start(mode: string) {
  await stop();
  const log = openSync(`${DIR}/${mode}.txt`, "w");
  server = spawn("node", ["serve.mjs"], { stdio: ["ignore", log, log], env: { ...process.env, MODE: mode, PORT, BASE_URL: URL, DATABASE_URL: `file:./${DIR}/e2e.db`, BETTER_AUTH_SECRET: "only-for-tests-only-for-tests-only", ADMIN_EMAILS: "admin@example.com" } });
  await expect.poll(() => fetch(`${URL}/api/health`).then((r) => r.ok, () => false), { timeout: 15_000 }).toBe(true);
}
test.afterAll(stop);

test("the notes made without accounts belong to the administrator when there are accounts", async ({ page }) => {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  await start("local");
  await page.goto(URL);
  await page.locator("input[type=file]").first().setInputFiles("e2e/speech.wav");
  const saved = async () => (await (await page.request.get(`${URL}/api/sync`)).json()).notes?.[0]?.audio;
  await expect.poll(saved, { timeout: 15_000 }).toBeTruthy();

  await start("private");
  await page.goto(URL);
  await expect(page.getByText("This copy is private.")).toBeVisible();
  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByRole("button", { name: "Send me a link" }).click();
  const link = () => readFileSync(`${DIR}/private.txt`, "utf8").match(/http\S+token=\S+/)?.[0];
  await expect.poll(link).toBeTruthy();
  await page.goto(link()!);
  await expect(page.locator(".list li")).toHaveCount(1, { timeout: 15_000 });
  expect(await saved()).toBeTruthy();
  await page.locator(".list a").first().click();
  await expect.poll(() => page.locator("audio").evaluate((a: HTMLAudioElement) => a.duration)).toBeGreaterThan(10);
});
