import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { headers } from "./serve.config.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
// GPL: the page links to the source of exactly what is running
const git = () => { try { return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; } };
const commit = process.env.SOURCE_COMMIT || git();

export default defineConfig({
  server: { port: 3000, headers },
  worker: { format: "es" },
  // The CSP does not let fonts come inside the CSS
  build: { assetsInlineLimit: 0 },
  define: {
    // The project, for the star and to share it. SOURCE_URL is the code of this copy, which may have changes
    __REPO_URL__: JSON.stringify(pkg.repository),
    __VERSION__: JSON.stringify(`${pkg.version}${commit ? ` (${commit.slice(0, 7)})` : ""}`),
    __SOURCE_URL__: JSON.stringify((process.env.SOURCE_URL || pkg.repository) + (commit ? `/tree/${commit}` : "")),
  },
  plugins: [tanstackStart({ spa: { enabled: true } }), react()],
});
