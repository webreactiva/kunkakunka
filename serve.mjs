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
if (!health.ok) { console.error("The server cannot start: check MODE, DATABASE_URL and BETTER_AUTH_SECRET."); process.exit(1); }
const { mode } = await health.json();

const files = staticMiddleware({ dir: "dist/client", dotfiles: false });
const page = () => new Response(shell, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });

// Who is calling, to count the demo. Behind a proxy it is what the proxy saw: the last address of the list, the only one a visitor cannot invent
const PRIVATE = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd]|fe[89ab])/i;
function clientIp(request) {
  const peer = (request.ip ?? "").replace(/^::ffff:/i, ""), named = process.env.CLIENT_IP_HEADER && request.headers.get(process.env.CLIENT_IP_HEADER);
  if (!PRIVATE.test(peer)) return peer || "unknown";
  return (named || request.headers.get("x-forwarded-for")?.split(",").at(-1) || peer).trim().replace(/^::ffff:/i, "");
}

const server = serve({
  port: Number(process.env.PORT || 3000),
  // Without accounts it only listens to this computer, unless HOST says something else
  hostname: process.env.HOST || (mode === "local" ? "127.0.0.1" : undefined),
  async fetch(request) {
    const { pathname } = new URL(request.url);
    let res;
    if (pathname.startsWith("/api/")) { request.headers.set("x-kunka-ip", clientIp(request)); res = await app.fetch(request); }
    // Only if the service worker is not there to receive what is shared: the files are not wanted here
    else if (pathname === "/share" && request.method === "POST") res = new Response(null, { status: 303, headers: { location: "/" } });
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
if (mode !== "local" && !process.env.ADMIN_EMAILS?.trim() && !process.env.ALLOWED_EMAILS?.trim()) console.warn("ADMIN_EMAILS is empty: nobody can manage access, and in a new copy nobody can be let in.");
console.log(`kunkakunka, mode "${mode}": ${process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`}`);
