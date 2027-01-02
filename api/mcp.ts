// The MCP server, over stdio: one tool, to transcribe a file of this computer. How to use it: docs/api.md
// What it shows and says is in contract/mcp.json, and the one in Kotlin (kotlin/mcp) reads the same.
// Nothing else can be written to the standard output: it is where the protocol goes.
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute } from "node:path";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError, type CallToolResult, type Tool } from "@modelcontextprotocol/sdk/types.js";
import pkg from "../package.json" with { type: "json" };
import { fill, readArgs, SAYS, TOOLS } from "../shared/contract.ts";
import { hms, plainText, toSrt, toTimed, type Paragraph } from "../shared/transcript.ts";
import { missing, transcribe } from "./transcribe.ts";

const FORMATS: Record<string, (ps: Paragraph[]) => string> = { text: plainText, timed: toTimed, srt: toSrt };
const answer = (text: string, isError = false): CallToolResult => ({ isError, content: [{ type: "text", text }] });
const error = (text: string, values?: Record<string, string>) => answer(fill(text, values), true);

const server = new Server({ name: pkg.name, version: pkg.version }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: TOOLS as Tool[] }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }, { signal, sendNotification, _meta }) => {
  const tool = TOOLS.find((t) => t.name === params.name);
  if (!tool) throw new McpError(ErrorCode.InvalidParams, `Tool not found: ${params.name}`);
  const read = readArgs(tool, params.arguments ?? {});
  if ("wrong" in read) return answer(read.wrong, true);
  const { path, language, format } = read.args, file = path!.replace(/^~(?=\/)/, homedir()), lack = missing();
  if (lack) return answer(lack, true);
  if (!isAbsolute(file)) return error(SAYS.notAbsolute);
  // In Windows, looking at one would call that computer
  if (/^[\\/]{2}/.test(file)) return error(SAYS.network);
  const there = await stat(file).catch(() => null);
  if (!there?.isFile()) return error(there?.isDirectory() ? SAYS.folder : SAYS.noFile, { file });
  try {
    const token = _meta?.progressToken;
    const { paragraphs } = await transcribe(file, {
      lang: language, signal,
      onProgress: (s) => { if (token !== undefined) void sendNotification({ method: "notifications/progress", params: { progressToken: token, progress: s, message: fill(SAYS.progress, { clock: hms(s) }) } }).catch(() => {}); },
    });
    return answer(paragraphs.length ? FORMATS[format!](paragraphs) : SAYS.noSpeech);
  } catch (e) { return error(SAYS.failed, { reason: e instanceof Error ? e.message : String(e) }); }
});
process.stdin.on("end", () => process.exit()); // whoever started it has gone
await server.connect(new StdioServerTransport());
