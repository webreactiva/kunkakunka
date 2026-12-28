// The licences of everything the app is made with, in one file next to it. Most of them ask for their notice to travel with the copies.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const list = (...a) => Object.values(JSON.parse(execFileSync("pnpm", ["licenses", "list", "--json", ...a], { maxBuffer: 1e8 }))).flat();
// The fonts are development packages, but they are in the build
const all = [...list("--prod"), ...list("--dev").filter((p) => p.name.startsWith("@fontsource"))].sort((a, b) => (a.name < b.name ? -1 : 1));
const rule = "=".repeat(80), own = (title, file) => `${rule}\n${title}\n\n${readFileSync(file, "utf8").trim()}\n`;
// The speech engine is not a package, and its licence asks for a copy to go with it
const out = [
  readFileSync("THIRD_PARTY.md", "utf8"),
  own("kunkakunka and tinyasr, GPL-3.0-or-later", "LICENSE"),
  own("Silero VAD, inside tinyasr, MIT", "licences/silero-vad.txt"),
  own("Whisper, inside tinyasr, MIT", "licences/whisper.txt"),
];
for (const p of all) {
  const dir = p.paths?.[0], file = dir && readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f));
  out.push(`${rule}\n${p.name} ${p.versions.join(", ")}\n${p.license}${p.homepage ? `\n${p.homepage}` : ""}\n\n${file ? readFileSync(`${dir}/${file}`, "utf8").trim() : `(The package has no licence file. Author: ${p.author ?? "unknown"})`}\n`);
}
writeFileSync("dist/client/licenses.txt", out.join("\n"));
console.log(`licences: ${all.length} packages`);
