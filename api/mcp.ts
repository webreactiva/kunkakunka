// The MCP server, over stdio: one tool, to transcribe a file of this computer. How to use it: docs/api.md
// Nothing else can be written to the standard output: it is where the protocol goes.
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import pkg from "../package.json" with { type: "json" };
import { paragraphText, plainText, toSrt } from "../shared/transcript.ts";
import { LANGS, missing, transcribe } from "./transcribe.ts";

const server = new McpServer({ name: pkg.name, version: pkg.version });
const clock = (s: number) => new Date(s * 1000).toISOString().slice(11, 19);

server.registerTool("transcribe", {
  title: "Transcribe audio or video",
  description: "Writes down what is said in an audio or video file of this computer. It runs here: the audio is not sent anywhere. The result is a draft: names and technical terms can be wrong, and it does not say who is speaking. A long recording takes minutes.",
  inputSchema: {
    path: z.string().describe("Absolute path of the file. It can start with ~/"),
    language: z.enum(LANGS as [string, ...string[]]).optional().describe("Spoken language. Without it, it is detected"),
    format: z.enum(["text", "timed", "srt"]).default("text").describe("text: paragraphs. timed: each paragraph with the time it starts. srt: subtitles"),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, async ({ path, language, format }, { signal, sendNotification, _meta }) => {
  const error = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
  const file = path.replace(/^~(?=\/)/, homedir()), lack = missing();
  if (lack) return error(lack);
  if (!isAbsolute(file)) return error("The path has to be absolute.");
  // In Windows, looking at one would call that computer
  if (/^[\\/]{2}/.test(file)) return error("Network paths are not allowed: copy the file to this computer.");
  const there = await stat(file).catch(() => null);
  if (!there?.isFile()) return error(there?.isDirectory() ? `${file} is a folder: give the path of one file.` : `There is no file at ${file}`);
  try {
    const token = _meta?.progressToken;
    const { paragraphs } = await transcribe(file, {
      lang: language, signal,
      onProgress: (s) => { if (token !== undefined) void sendNotification({ method: "notifications/progress", params: { progressToken: token, progress: s, message: `${clock(s)} of audio read` } }).catch(() => {}); },
    });
    if (!paragraphs.length) return { content: [{ type: "text" as const, text: "(No speech was found in this file.)" }] };
    const text = format === "srt" ? toSrt(paragraphs) : format === "timed" ? paragraphs.map((p) => `[${clock(p[0][1])}] ${paragraphText(p)}`).join("\n\n") : plainText(paragraphs);
    return { content: [{ type: "text" as const, text }] };
  } catch (e) { return error(`The file could not be transcribed: ${e instanceof Error ? e.message : e}`); }
});
process.stdin.on("end", () => process.exit()); // whoever started it has gone
await server.connect(new StdioServerTransport());
