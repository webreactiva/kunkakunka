// The production server: static files, the app shell for every page and the API.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { serve } from "srvx";
import { staticMiddleware } from "srvx/static";
import { csp, headers } from "./serve.config.mjs";

if (existsSync(".env")) process.loadEnvFile(".env");
process.env.NODE_ENV ??= "production";
const { default: app } = await import("./dist/server/server.js");

const shell = readFileSync("dist/client/_shell.html", "utf8");
const hashes = [...shell.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
const policy = csp(hashes);

// Open the database now: a wrong setting must stop the start, not the first user
const health = await app.fetch(new Request("http://localhost/api/health"));
if (!health.ok) { console.error("The server cannot start: check DATABASE_URL and BETTER_AUTH_SECRET."); process.exit(1); }

const files = staticMiddleware({ dir: "dist/client", dotfiles: false });
const page = () => new Response(shell, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });

const server = serve({
  port: Number(process.env.PORT ?? 3000),
  hostname: process.env.HOST,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    let res;
    if (pathname.startsWith("/api/")) res = await app.fetch(request);
    else if (pathname === "/") res = page();
    else {
      res = await files(request, () => (/\.\w+$/.test(pathname) ? new Response("Not found", { status: 404 }) : page()));
      if (/^\/(assets|asr)\//.test(pathname) && res.ok) res.headers.set("cache-control", "public, max-age=31536000, immutable");
      else if (pathname === "/manifest.webmanifest") res.headers.set("content-type", "application/manifest+json");
      else if (pathname === "/sw.js") res.headers.set("cache-control", "no-cache");
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
    out.headers.set("content-security-policy", policy);
    if (request.headers.get("x-forwarded-proto") === "https") out.headers.set("strict-transport-security", "max-age=31536000");
    return out;
  },
});
await server.ready();
