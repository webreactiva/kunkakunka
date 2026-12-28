import { defineConfig } from "@playwright/test";
// E2E_PORT: to run them in two copies of the project at once
const port = process.env.E2E_PORT ?? "3199";
// One server for each way of using it. Each with a database of its own, and its log in a file, where the tests read the sign-in links
const server = (name: string, i: number, env: Record<string, string>) => {
  const dir = `test-results/${name}`, at = `${+port + i}`, url = `http://localhost:${at}`;
  return {
    command: `rm -rf ${dir} && mkdir -p ${dir} && node serve.mjs > ${dir}/log.txt 2>&1`, url: `${url}/api/health`, reuseExistingServer: false,
    env: { PORT: at, BASE_URL: url, DATABASE_URL: `file:./${dir}/e2e.db`, BETTER_AUTH_SECRET: "only-for-tests-only-for-tests-only", AI_API_KEY: "", ADMIN_EMAILS: "admin@example.com", ...env },
  };
};
export default defineConfig({
  testDir: "e2e", timeout: 60_000, workers: 2, fullyParallel: true, reporter: "list",
  use: {
    baseURL: `http://localhost:${port}`, locale: "en-US", permissions: ["microphone", "clipboard-read", "clipboard-write"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=e2e/speech.wav"] },
  },
  webServer: [
    server("server", 0, { MODE: "demo" }),
    // As someone who has just installed it: no settings
    server("local", 1, { MODE: "", BETTER_AUTH_SECRET: "", ADMIN_EMAILS: "" }),
    server("private", 2, { MODE: "private" }),
    server("open", 3, { MODE: "demo", REGISTRATION: "open" }),
  ],
});
