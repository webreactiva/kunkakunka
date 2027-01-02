// What the web and the Kotlin project share, in contract/. The Kotlin one runs the same cases (kotlin/core), and its MCP
// server is asked here the same questions as ours, once it is built: cd kotlin && ./gradlew :mcp:installDist
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import manifest from "../contract/asr-assets.json" with { type: "json" };
import asked from "../contract/cases/mcp.json" with { type: "json" };
import sound from "../contract/cases/sound.json" with { type: "json" };
import written from "../contract/cases/transcript.json" with { type: "json" };
import look from "../contract/look.json" with { type: "json" };
import { fill, TOOLS } from "../shared/contract.ts";
import { appendRaw, plainText, toSrt, toTimed, trimEmpty, type Paragraph, type RawWord } from "../shared/transcript.ts";
import { peakMeter } from "../src/engine/peaks.ts";
import { resampler } from "../src/engine/resample.ts";

const WRITE: Record<string, (ps: Paragraph[], raw: RawWord[]) => unknown> = { append: (ps, raw) => trimEmpty(appendRaw(ps, raw)), text: plainText, timed: toTimed, srt: toSrt };
it.each(written)("text: $name", (c) => expect(WRITE[c.fn](c.in[0] as never, c.in[1] as never)).toEqual(c.out));

it.each(sound.cases)("sound: $name", (c) => {
  const pcm = Float32Array.from({ length: c.samples }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / c.rate) * (i % c.rate) / c.rate);
  const r = resampler(c.rate), m = peakMeter(), out: number[] = [];
  for (let i = 0; i < pcm.length; i += c.piece) { const p = pcm.subarray(i, i + c.piece); if (c.fn === "peaks") m.push(p); else out.push(...r.push(p)); }
  if (c.fn === "peaks") return expect(m.result()).toEqual(c.out);
  out.push(...r.flush());
  expect(out.length).toBe(c.length);
  out.filter((_, i) => i % c.every! === 0).forEach((v, i) => expect(v).toBeCloseTo(c.out[i], 4));
});

it("the colours are those of the page", () => {
  const root = /:root \{[^]*?\n\}/.exec(readFileSync("src/styles.css", "utf8"))![0], six = (h: string) => h.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3");
  const css = [...root.matchAll(/--([\w-]+): ([^;]*#[^;]+);/g)].map(([, name, v]) => {
    const [day, night = day] = v.match(/#[0-9a-f]+/g)!.map(six);
    return [name.replace(/-(\w)/g, (_, c) => c.toUpperCase()), [day, night]];
  });
  expect(look.colours).toEqual(Object.fromEntries(css));
});

it("the model is the same one everywhere", () => {
  expect(TOOLS[0].inputSchema.properties.language.enum).toEqual(manifest.langs);
  // The same commit, as WebAssembly here and compiled for each system there
  const commit = manifest.source.split("/").at(-2)!;
  expect(commit).toMatch(new RegExp(`^${manifest.version}`));
  expect(readFileSync("kotlin/engine/Cargo.toml", "utf8")).toContain(`rev = "${commit}"`);
});

const KOTLIN = resolve("kotlin/mcp/build/install/kunkakunka-mcp/bin/kunkakunka-mcp");
const SERVERS = [{ of: "web", command: process.execPath, args: ["api/mcp.ts"], there: true }, { of: "Kotlin", command: KOTLIN, args: [], there: existsSync(KOTLIN) || !!process.env.KOTLIN }];
const answers: Record<string, string[]> = {};
describe.each(SERVERS)("the MCP server, in $of", ({ of, command, args, there }) => {
  let mcp: Client, places: Record<string, string>;
  beforeAll(async () => {
    if (!there) return;
    const empty = await mkdtemp(join(tmpdir(), "kunka-contract-"));
    await writeFile(join(empty, "notes.txt"), "no sound here");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", "3", join(empty, "silence.wav")]);
    places = { speech: resolve("e2e/speech.wav"), empty };
    mcp = new Client({ name: "test", version: "1" });
    await mcp.connect(new StdioClientTransport({ command, args }));
  }, 30_000);
  afterAll(() => mcp?.close());

  it.skipIf(!there)("shows itself as the contract says", async () => {
    expect(mcp.getServerVersion()).toEqual({ name: "kunkakunka", version: JSON.parse(readFileSync("package.json", "utf8")).version });
    expect(Object.keys(mcp.getServerCapabilities()!)).toEqual(["tools"]);
    expect((await mcp.listTools()).tools).toEqual(TOOLS);
  });

  it.skipIf(!there).each(asked.cases)("$name", async (c) => {
    const put = (s: string) => fill(s, places).replaceAll("{empty}", places.empty);
    const r = await mcp.callTool({ name: "transcribe", arguments: Object.fromEntries(Object.entries(c.arguments).map(([k, v]) => [k, typeof v === "string" ? put(v) : v])) }) as { isError?: boolean; content: { text: string }[] };
    const text = r.content[0].text;
    expect(r.isError ?? false, text).toBe(c.isError);
    if (c.text !== undefined) expect(text).toBe(put(c.text));
    for (const piece of c.has ?? []) expect(text).toContain(piece);
    if (!c.isError) (answers[c.name] ??= []).push(`${text}`);
  }, 30_000);

  it.skipIf(!there)("there is no other tool", async () => {
    await expect(mcp.callTool({ name: "nope", arguments: {} })).rejects.toMatchObject({ code: -32602, message: expect.stringContaining("Tool not found: nope") });
  });

  it.skipIf(!there)("says how it goes", async () => {
    const seen: unknown[] = [];
    await mcp.callTool({ name: "transcribe", arguments: { path: places.speech, language: "en" } }, undefined, { onprogress: (p) => seen.push(p) });
    expect(seen[0]).toMatchObject({ progress: expect.any(Number), message: expect.stringMatching(/^00:00:\d\d of audio read$/) });
  }, 30_000);

  it.skipIf(!there)("a cancelled file does not stop the next one", async () => {
    const stop = new AbortController(), call = { name: "transcribe", arguments: { path: places.speech, language: "en" } };
    const gone = mcp.callTool(call, undefined, { signal: stop.signal }).catch(() => "gone");
    setTimeout(() => stop.abort(), 100);
    expect(await gone).toBe("gone");
    expect((await mcp.callTool(call)).isError ?? false).toBe(false);
  }, 30_000);

  it.skipIf(!there)("never gives a cut text as if it were whole", async () => {
    // An ffmpeg that is killed halfway, as when there is no memory left
    await writeFile(join(places.empty, "ffmpeg"), '#!/bin/sh\n[ "$1" = -version ] && exit 0\nhead -c 640000 /dev/zero\nkill -9 $$\n', { mode: 0o755 });
    const other = new Client({ name: "test", version: "1" });
    await other.connect(new StdioClientTransport({ command, args, env: { ...process.env as Record<string, string>, PATH: `${places.empty}:${process.env.PATH}` } }));
    expect(await other.callTool({ name: "transcribe", arguments: { path: places.speech } })).toMatchObject({ isError: true, content: [{ text: "The file could not be transcribed: ffmpeg was stopped before the end" }] });
    await other.close();
  }, 30_000);

  it.runIf(there && of === "Kotlin")("writes the same as the one of the web, letter by letter", () => {
    expect(Object.keys(answers).length).toBeGreaterThan(3);
    for (const [web, kotlin] of Object.values(answers)) expect(kotlin).toBe(web);
  });
});
