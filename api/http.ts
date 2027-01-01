// The API: POST /v1/audio/transcriptions, in the shape of OpenAI's. How to use it: docs/api.md
import { createHash, timingSafeEqual } from "node:crypto";
import { createWriteStream, rmSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import busboy from "busboy";
import { serve } from "srvx";
import { plainText, toSrt } from "../shared/transcript.ts";
import { LANGS, missing, transcribe, TranscribeError, type Result } from "./transcribe.ts";

const env = process.env, port = Number(env.API_PORT || 3737), hostname = env.API_HOST || "127.0.0.1", token = env.API_TOKEN?.trim();
const MAX = Number(env.API_MAX_MB || 500) * 1e6;
const problem = missing() ?? (!(MAX > 0) ? "API_MAX_MB has to be a number of MB, such as 500." : null)
  ?? (!(Number.isInteger(port) && port > 0 && port < 65536) ? "API_PORT has to be a number between 1 and 65535." : null) ?? (!token && !/^(127\.\d+\.\d+\.\d+|::1|localhost)$/.test(hostname) ? "API_HOST opens the API to other computers: set API_TOKEN too, with a long random text." : null);
if (problem) { console.error(problem); process.exit(1); }

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
class Refused extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

const hash = (s: string) => createHash("sha256").update(s).digest();
/** With a token, whoever has it. Without one, only programs of this computer: not web pages, nor a name of another website that points here. */
function check(request: Request) {
  if (token) {
    if (!timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${token}`))) throw new Refused(401, "unauthorized", "Send the token: Authorization: Bearer …");
    return;
  }
  const name = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(name) || request.headers.has("origin") || !["none", null].includes(request.headers.get("sec-fetch-site")))
    throw new Refused(403, "not-local", "Without API_TOKEN, only programs of this computer can ask, and not web pages.");
}

/** The form: the audio goes to `path` as it arrives, and the rest is returned. */
async function receive(request: Request, path: string): Promise<Map<string, string>> {
  const big = new Refused(413, "too-large", `The limit is ${MAX / 1e6} MB (API_MAX_MB).`), fields = new Map<string, string>();
  if (Number(request.headers.get("content-length") ?? 0) > MAX) throw big;
  let size = 0, saved: Promise<void> | null = null;
  try {
    const form = busboy({ headers: { "content-type": request.headers.get("content-type") ?? "" }, limits: { fields: 50, fieldSize: 100_000 } });
    form.on("field", (name, value) => { fields.set(name, value); });
    form.on("file", (name, file) => {
      if (name !== "file" || saved) return file.resume();
      saved = pipeline(file, createWriteStream(path, { mode: 0o600 }));
      saved.catch((e) => form.destroy(e));
    });
    await pipeline(Readable.fromWeb(request.body as never), async function* (body: AsyncIterable<Uint8Array>) {
      for await (const c of body) { if ((size += c.length) > MAX) throw big; yield c; }
    }, form);
    await saved;
  } catch (e) {
    if (e === big || (e as NodeJS.ErrnoException).code === "ENOSPC") throw e;
    throw new Refused(400, "invalid", "Send a form (multipart/form-data) with the audio in `file`.");
  }
  if (!saved) throw new Refused(400, "invalid", "The audio is missing: send it in `file`.");
  return fields;
}

const FORMATS: Record<string, (r: Result) => Response> = {
  json: (r) => json({ text: plainText(r.paragraphs) }),
  text: (r) => new Response(`${plainText(r.paragraphs)}\n`, { headers: { "content-type": "text/plain; charset=utf-8" } }),
  srt: (r) => new Response(toSrt(r.paragraphs), { headers: { "content-type": "application/x-subrip; charset=utf-8" } }),
  verbose_json: (r) => json({
    task: "transcribe", language: r.lang, duration: r.duration, text: plainText(r.paragraphs),
    words: r.paragraphs.flat().map(([word, start, end]) => ({ word, start, end })),
    segments: r.paragraphs.map((p, id) => ({ id, start: p[0][1], end: p[p.length - 1][2], text: plainText([p]) })),
  }),
};

// Closing it, or its terminal, deletes the audios too
const folders = new Set<string>();
process.on("exit", () => { for (const f of folders) rmSync(f, { recursive: true, force: true }); });
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(s, () => process.exit());

async function transcription(request: Request) {
  // In a file, and not straight to ffmpeg: in some formats, such as m4a, the index is at the end
  const folder = await mkdtemp(join(tmpdir(), "kunkakunka-")), path = join(folder, "audio");
  folders.add(folder);
  try {
    const f = await receive(request, path), lang = (f.get("language") ?? "").trim().toLowerCase().split(/[-_]/)[0], format = f.get("response_format") || "json";
    if (lang && !LANGS.includes(lang)) throw new Refused(400, "invalid", `\`language\` can be ${LANGS.join(", ")}. Without it, it is detected.`);
    if (!Object.hasOwn(FORMATS, format)) throw new Refused(400, "invalid", `\`response_format\` can be ${Object.keys(FORMATS).join(", ")}.`);
    // Clients that ask for it do not understand a whole answer: they would show nothing
    if (f.get("stream") === "true") throw new Refused(400, "invalid", "`stream` is not supported: leave it out.");
    return FORMATS[format](await transcribe(path, { lang: lang || undefined, signal: request.signal }));
  } finally { await rm(folder, { recursive: true, force: true }); folders.delete(folder); }
}

process.on("uncaughtException", (e: NodeJS.ErrnoException) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${port} is taken: choose another with API_PORT.` : e);
  process.exit(1);
});
const server = serve({
  port, hostname, silent: true, gracefulShutdown: false,
  async fetch(request) {
    try {
      check(request);
      const route = `${request.method} ${new URL(request.url).pathname}`;
      if (route === "GET /health") return json({ ok: true });
      if (route === "POST /v1/audio/transcriptions") return await transcription(request);
      throw new Refused(404, "not-found", "There is only POST /v1/audio/transcriptions and GET /health.");
    } catch (e) {
      const [status, code, message] = e instanceof Refused ? [e.status, e.code, e.message]
        : e instanceof TranscribeError && e.code === "bad-audio" ? [400, e.code, `The audio cannot be read: ${e.message}`]
        : request.signal.aborted ? [499, "aborted", "The request was cancelled."]
        : (console.error(e), [500, "server", "The transcription failed. The reason is in the log of the API."]);
      return json({ error: { code, message } }, status);
    }
  },
});
await server.ready();
console.log(`kunkakunka API: http://${hostname.includes(":") ? `[${hostname}]` : hostname}:${port}/v1/audio/transcriptions`);
