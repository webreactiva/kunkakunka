// Downloads tinyasr's WebAssembly and models, at the pinned commit, into public/asr. Checks every hash.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const { commit, files } = JSON.parse(await readFile(new URL("../shared/asr-assets.json", import.meta.url), "utf8"));
const dir = new URL(`../public/asr/${commit.slice(0, 8)}/`, import.meta.url);
const sha = (b) => createHash("sha256").update(b).digest("hex");
await mkdir(dir, { recursive: true });

for (const [name, f] of Object.entries(files)) {
  const path = new URL(name, dir);
  const have = await readFile(path).catch(() => null);
  if (have && sha(have) === f.sha256) continue;
  const url = `https://raw.githubusercontent.com/dkaraush/tinyasr/${commit}/${f.from}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  if (sha(body) !== f.sha256) throw new Error(`${name}: the hash does not match`);
  await writeFile(path, body);
  console.log(`${name} (${(body.length / 1e6).toFixed(1)} MB)`);
}
console.log("asr assets ready");
