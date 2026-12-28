// Runs the built engine in Chromium over a file and measures time and memory.
// pnpm build && node scripts/bench.mjs AUDIO [--model tinyasr] [--lang es|auto] [--threads 4] [--set beam=1] [--no-encode] [--no-asr] [--out text.txt]
import { execSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { serve } from "srvx";
import { staticMiddleware } from "srvx/static";
import { headers } from "../serve.config.mjs";

const { values: o, positionals: [audio] } = parseArgs({ allowPositionals: true, options: { model: { type: "string", default: "" }, lang: { type: "string", default: "auto" }, threads: { type: "string", default: "4" }, set: { type: "string", multiple: true, default: [] }, "no-encode": { type: "boolean" }, "no-asr": { type: "boolean" }, out: { type: "string" } } });
// Numbers for the engine: for tinyasr, `beam`
const tuning = Object.fromEntries(o.set.map((s) => s.split("=")).map(([k, v]) => [k, +v]));
const files = staticMiddleware({ dir: "dist/client" });
const server = serve({ port: 0, silent: true, async fetch(r) {
  const res = new URL(r.url).pathname === "/" ? new Response("<!doctype html><input type=file>", { headers: { "content-type": "text/html" } }) : await files(r, () => new Response("", { status: 404 }));
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
} });
await server.ready();
const browser = await chromium.launch(), page = await browser.newPage();
await page.goto(`http://localhost:${new URL(server.url).port}/`);
const pids = () => execSync("ps -eo pid,rss,args").toString().split("\n").filter((l) => l.includes("--type=renderer")).map((l) => l.trim().split(/\s+/));
let peak = 0;
const timer = setInterval(() => { peak = Math.max(peak, ...pids().map((p) => p[1] / 1024)); }, 400);
await page.setInputFiles("input", audio);
const worker = "/assets/" + readdirSync("dist/client/assets").find((f) => f.startsWith("engine.worker"));
const r = await page.evaluate(({ worker, asr, encode }) => new Promise((ok) => {
  const w = new Worker(worker, { type: "module" }); let ps = [], ready = null, lang = null;
  w.onerror = (e) => ok({ error: e.message });
  w.onmessage = ({ data: e }) => {
    if (e.type === "words") ps = [...ps.slice(0, e.from), ...e.paragraphs];
    if (e.type === "ready") ready = e;
    if (e.type === "lang") lang = e;
    if (e.type === "error") ok({ error: `${e.code}: ${e.detail}` });
    if (e.type === "done") ok({ ...e, audio: e.audio?.size, peaks: e.peaks.length, ps, ready, lang });
  };
  w.postMessage({ type: "start", source: document.querySelector("input").files[0], encode, asr });
}), { worker, encode: !o["no-encode"], asr: o["no-asr"] ? null : { model: o.model, lang: o.lang, threads: +o.threads, tuning } });
clearInterval(timer);
if (r.error) { console.error(r.error); process.exitCode = 1; } else {
  console.log(JSON.stringify({ audio: +r.duration.toFixed(1), seconds: +(r.ms / 1000).toFixed(1), speed: +(r.duration / (r.ms / 1000)).toFixed(1), peakMB: Math.round(peak), threads: r.ready?.threads, ...tuning, lang: r.lang?.lang ?? o.lang, words: r.ps.flat().length, compressedKB: r.audio && Math.round(r.audio / 1000) }));
  if (o.out) writeFileSync(o.out, r.ps.map((p) => p.map((w) => w[0]).join(" ")).join("\n\n") + "\n");
}
await browser.close(); await server.close(true);
