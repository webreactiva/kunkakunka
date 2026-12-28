import { defineConfig } from "@playwright/test";
// E2E_PORT: to run them in two copies of the project at once
const port = process.env.E2E_PORT ?? "3199";
export default defineConfig({
  testDir: "e2e", timeout: 60_000, workers: 2, fullyParallel: true, reporter: "list",
  use: {
    baseURL: `http://localhost:${port}`, locale: "en-US", permissions: ["microphone", "clipboard-read", "clipboard-write"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=e2e/speech.wav"] },
  },
  // A database of its own, and the sign-in links in a file, where the tests read them
  webServer: { command: "rm -rf test-results/server && mkdir -p test-results/server && node serve.mjs > test-results/server/log.txt 2>&1", url: `http://localhost:${port}/api/health`, reuseExistingServer: false,
    env: { PORT: port, BASE_URL: `http://localhost:${port}`, DATABASE_URL: "file:./test-results/server/e2e.db", BETTER_AUTH_SECRET: "only-for-tests-only-for-tests-only", AI_API_KEY: "", ADMIN_EMAILS: "admin@example.com" } },
});
