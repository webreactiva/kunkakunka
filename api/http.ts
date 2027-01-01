// The API: POST /v1/audio/transcriptions, in the shape of OpenAI's. How to use it: docs/api.md
import { createHash, timingSafeEqual } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "srvx";
import { plainText, toSrt } from "../shared/transcript.ts";
import { LANGS, missing, transcribe, TranscribeError, type Result } from "./transcribe.ts";

const env = process.env, port = Number(env.API_PORT || 3737), hostname = env.API_HOST || "127.0.0.1", token = env.API_TOKEN?.trim();
const MAX = Number(env.API_MAX_MB || 500) * 1e6;
const problem = missing() ?? (!token && !/^(127\.\d+\.\d+\.\d+|::1|localhost)$/.test(hostname) ? "API_HOST opens the API to other computers: set API_TOKEN too, with a long random text." : null);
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

async function form(request: Request): Promise<FormData> {
  const big = new Refused(413, "too-large", `The limit is ${MAX / 1e6} MB (API_MAX_MB).`);
  if (Number(request.headers.get("content-length") ?? 0) > MAX) throw big;
  let n = 0;
  const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(c, to) { if ((n += c.length) > MAX) to.error(big); else to.enqueue(c); } }));
  try { return await new Response(body, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData(); } catch {
    throw n > MAX ? big : new Refused(400, "invalid", "Send a form (multipart/form-data) with the audio in `file`.");
  }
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

async function transcription(request: Request) {
  const f = await form(request), file = f.get("file"), lang = String(f.get("language") ?? "").trim().toLowerCase(), format = String(f.get("response_format") || "json");
  if (!(file instanceof File) || !file.size) throw new Refused(400, "invalid", "The audio is missing: send it in `file`.");
  if (lang && !LANGS.includes(lang)) throw new Refused(400, "invalid", `\`language\` can be ${LANGS.join(", ")}. Without it, it is detected.`);
  if (!Object.hasOwn(FORMATS, format)) throw new Refused(400, "invalid", `\`response_format\` can be ${Object.keys(FORMATS).join(", ")}.`);
  // To a file: in some formats, such as m4a, the index is at the end
  const dir = await mkdtemp(join(tmpdir(), "kunkakunka-")), path = join(dir, "audio");
  try {
    await writeFile(path, file.stream(), { mode: 0o600 });
    return FORMATS[format](await transcribe(path, { lang: lang || undefined, signal: request.signal }));
  } finally { await rm(dir, { recursive: true, force: true }); }
}

const server = serve({
  port, hostname, silent: true,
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
