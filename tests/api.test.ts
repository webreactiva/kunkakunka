// The API and the MCP server as they are used: two programs, with the real model and ffmpeg. They need `pnpm assets`.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { openAsBlob } from "node:fs";
import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, expect, it } from "vitest";

const SPEECH = resolve("e2e/speech.wav"), SAYS = /ask not what your country can do for you/i;
const PORT = 3797, OPEN = PORT + 1, at = (p: number) => `http://127.0.0.1:${p}/v1/audio/transcriptions`;
const running: ChildProcess[] = [];
let tmp: string, mcp: Client;

const left = async () => (await readdir(tmp)).filter((f) => f.startsWith("kunkakunka-"));
/** Starts it, and waits for what it has to say. */
const start = (env: Record<string, string>, says = "kunkakunka API") => new Promise<ChildProcess>((ok, fail) => {
  const p = spawn(process.execPath, ["api/http.ts"], { env: { ...process.env, TMPDIR: tmp, ...env } });
  running.push(p);
  let said = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { said += d; if (said.includes(says)) ok(p); });
  p.on("exit", () => fail(new Error(said)));
});
const ask = async (fields: Record<string, string | Blob> = {}, { port = PORT, headers = {} } = {}) => {
  const body = new FormData();
  for (const [k, v] of Object.entries({ file: await openAsBlob(SPEECH), ...fields })) if (v) body.set(k, v);
  return fetch(at(port), { method: "POST", body, headers });
};

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), "kunka-test-"));
  mcp = new Client({ name: "test", version: "1" });
  await Promise.all([
    start({ API_PORT: `${PORT}`, API_MAX_MB: "1" }),
    start({ API_PORT: `${OPEN}`, API_HOST: "0.0.0.0", API_TOKEN: "secret" }),
    mcp.connect(new StdioClientTransport({ command: process.execPath, args: ["api/mcp.ts"] })),
  ]);
}, 30_000);
afterAll(async () => { for (const p of running) p.kill(); await mcp.close(); });

it("transcribes, in every format, and leaves no audio behind", async () => {
  const all = await (await ask({ response_format: "verbose_json", model: "whisper-1" })).json();
  expect(all).toMatchObject({ language: "en", duration: expect.closeTo(11, 0), text: expect.stringMatching(SAYS) });
  expect(all.words.length).toBeGreaterThan(15);
  expect(all.words[0]).toEqual({ word: expect.any(String), start: expect.any(Number), end: expect.any(Number) });
  // Two at once: they wait for each other
  const [plain, srt] = await Promise.all([ask({ language: "en-US" }), ask({ response_format: "srt" })]);
  expect((await plain.json()).text).toMatch(SAYS);
  expect(await srt.text()).toMatch(/^1\n00:00:0\d,\d{3} --> /);
  expect(await left()).toEqual([]);
}, 60_000);

it("says what is wrong with a request", async () => {
  const fails = async (fields: Record<string, string | Blob>) => { const r = await ask(fields); return [r.status, (await r.json()).error.code]; };
  expect(await fails({ file: "" })).toEqual([400, "invalid"]);
  expect(await fails({ language: "xx" })).toEqual([400, "invalid"]);
  expect(await fails({ stream: "true" })).toEqual([400, "invalid"]);
  expect((await fetch(at(PORT), { method: "POST", body: "not a form" })).status).toBe(400);
  expect(await fails({ response_format: "constructor" })).toEqual([400, "invalid"]);
  expect(await fails({ file: new Blob(["this is not audio"]) })).toEqual([400, "bad-audio"]);
  expect(await fails({ file: new Blob([new Uint8Array(1_100_000)]) })).toEqual([413, "too-large"]);
  // A playlist could make ffmpeg read other files of the computer
  expect(await fails({ file: new Blob([`#EXTM3U\n#EXTINF:11,\n${SPEECH}\n#EXT-X-ENDLIST\n`]) })).toEqual([400, "bad-audio"]);
  expect((await ask()).status).toBe(200);
}, 60_000);

it("does not answer web pages, nor other names", async () => {
  for (const headers of [{ origin: "https://example.com" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }] as Record<string, string>[]) expect((await ask({}, { headers })).status).toBe(403);
  const status = await new Promise((ok) => request({ port: PORT, host: "127.0.0.1", path: "/health", headers: { host: "evil.example" } }, (r) => { r.resume(); ok(r.statusCode); }).end());
  expect(status).toBe(403);
});

it("is open to other computers only with a token", async () => {
  await start({ API_PORT: "3799", API_HOST: "0.0.0.0", API_TOKEN: "" }, "set API_TOKEN");
  await start({ API_PORT: "3799", API_MAX_MB: "500MB" }, "API_MAX_MB has to be");
  expect((await ask({}, { port: OPEN })).status).toBe(401);
  expect((await ask({}, { port: OPEN, headers: { authorization: "Bearer other" } })).status).toBe(401);
  expect((await ask({}, { port: OPEN, headers: { authorization: "Bearer secret" } })).status).toBe(200);
}, 60_000);

it("a cancelled request does not stop the next one", async () => {
  const stop = new AbortController(), body = new FormData();
  body.set("file", await openAsBlob(SPEECH));
  const gone = fetch(at(PORT), { method: "POST", body, signal: stop.signal }).catch(() => "gone");
  setTimeout(() => stop.abort(), 150);
  expect(await gone).toBe("gone");
  expect((await (await ask()).json()).text).toMatch(SAYS);
  await expect.poll(left).toEqual([]);
}, 60_000);

it("closing it deletes the audio, and does not wait for anything", async () => {
  const own = join(tmp, "closing");
  await mkdir(own);
  const p = await start({ API_PORT: "3799", TMPDIR: own });
  const gone = ask({}, { port: 3799 }).catch(() => "gone");
  await expect.poll(() => readdir(own)).toHaveLength(1);
  p.kill("SIGHUP");
  await once(p, "exit");
  expect(await readdir(own)).toEqual([]);
  expect(await gone).toBe("gone");
}, 30_000);

it("never gives a cut text as if it were whole", async () => {
  const bin = join(tmp, "bin");
  await mkdir(bin);
  // An ffmpeg that is killed halfway, as when there is no memory left
  await writeFile(join(bin, "ffmpeg"), '#!/bin/sh\n[ "$1" = -version ] && exit 0\nhead -c 640000 /dev/zero\nkill -9 $$\n', { mode: 0o755 });
  await start({ API_PORT: "3796", PATH: `${bin}:${process.env.PATH}` });
  expect((await ask({}, { port: 3796 })).status).toBe(500);
}, 30_000);

it("the times are those of the video when its sound starts later", async () => {
  const late = join(tmp, "late.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=s=64x64:d=16", "-itsoffset", "5", "-i", SPEECH, "-c:a", "aac", late]);
  const { words } = await (await ask({ file: await openAsBlob(late), response_format: "verbose_json" })).json();
  expect(words[0].start).toBeGreaterThan(5);
}, 30_000);

it("MCP: one tool, that transcribes a file of this computer", async () => {
  expect((await mcp.listTools()).tools.map((t) => t.name)).toEqual(["transcribe"]);
  const call = async (args: Record<string, string>, options = {}) => {
    const r = await mcp.callTool({ name: "transcribe", arguments: args }, undefined, options) as { isError?: boolean; content: { text: string }[] };
    return [!!r.isError, r.content[0].text];
  };
  const seen: number[] = [];
  expect(await call({ path: SPEECH }, { onprogress: (p: { progress: number }) => seen.push(p.progress) })).toEqual([false, expect.stringMatching(SAYS)]);
  expect(seen.length).toBeGreaterThan(0);
  expect(await call({ path: SPEECH, format: "timed", language: "en" })).toEqual([false, expect.stringMatching(/^\[00:00:0\d\] /)]);
  await writeFile(join(tmp, "notes.txt"), "no sound here");
  expect(await call({ path: "e2e/speech.wav" })).toEqual([true, expect.stringContaining("absolute")]);
  expect(await call({ path: join(tmp, "gone.mp3") })).toEqual([true, expect.stringContaining("no file")]);
  expect(await call({ path: join(tmp, "notes.txt") })).toEqual([true, expect.stringContaining("could not")]);
}, 60_000);
