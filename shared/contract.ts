// What this project and the Kotlin one (kotlin/) have in common, read from contract/. What is in it, and how to change it: contract/README.md
import decoder from "../contract/ffmpeg.json" with { type: "json" };
import mcp from "../contract/mcp.json" with { type: "json" };

export const TOOLS = mcp.tools, SAYS = mcp.says;

/** Puts the values in the `{places}` of a text. */
export const fill = (text: string, values: Record<string, string> = {}) => text.replace(/\{(\w+)\}/g, (all, k: string) => values[k] ?? all);
export const decodeArgs = (path: string) => decoder.args.map((a) => fill(a, { path }));

interface Field { type: string; enum?: string[]; default?: string }
/** The arguments of a tool, with the ones left out, or what is wrong with them. Every argument is a text. */
export function readArgs(tool: (typeof TOOLS)[number], given: Record<string, unknown>): { args: Record<string, string | undefined> } | { wrong: string } {
  const args: Record<string, string | undefined> = {}, { properties, required } = tool.inputSchema;
  for (const [name, f] of Object.entries(properties as Record<string, Field>)) {
    const v = given[name] ?? f.default;
    if (v === undefined && !required.includes(name)) continue;
    if (f.enum && !f.enum.includes(v as string)) return { wrong: fill(SAYS.oneOf, { name, values: f.enum.join(", ") }) };
    if (typeof v !== "string") return { wrong: fill(SAYS.needs, { name }) };
    args[name] = v;
  }
  return { args };
}
