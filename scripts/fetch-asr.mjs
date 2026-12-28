// Downloads the files of every speech model in src/engine/models.ts into public/asr. Checks every hash.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { models } from "../src/engine/models.ts";

const sha = (b) => createHash("sha256").update(b).digest("hex");
for (const { id, manifest: { version, source, files } } of models()) {
  const dir = new URL(`../public/asr/${version}/`, import.meta.url);
  for (const [name, f] of Object.entries(files)) {
    const path = new URL(name, dir);
    const have = await readFile(path).catch(() => null);
    if (have && sha(have) === f.sha256) continue;
    const url = new URL(f.from, source), res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const body = Buffer.from(await res.arrayBuffer());
    if (sha(body) !== f.sha256) throw new Error(`${id}, ${name}: the hash does not match`);
    await mkdir(new URL(".", path), { recursive: true });
    await writeFile(path, body);
    console.log(`${id}: ${name} (${(body.length / 1e6).toFixed(1)} MB)`);
  }
}
console.log("speech models ready");
