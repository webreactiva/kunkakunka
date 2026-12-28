// Bundles the service worker with the list of files it has to keep. Runs after the Vite build.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { build } from "esbuild";

const root = "dist/client", files = [];
for (const f of await readdir(root, { recursive: true, withFileTypes: true })) {
  const path = `${f.parentPath}/${f.name}`.slice(root.length);
  if (f.isFile() && !/^\/(asr|startup)\//.test(path) && path !== "/sw.js" && path !== "/sample.webm") files.push(path);
}
files.sort();
const hash = createHash("sha256");
for (const f of files) hash.update(f).update(await readFile(root + f));
await build({
  entryPoints: ["src/sw.ts"], outfile: `${root}/sw.js`, bundle: true, minify: true, format: "iife", target: "es2022",
  define: { __FILES__: JSON.stringify(files), __BUILD__: JSON.stringify(hash.digest("hex").slice(0, 12)) },
});
console.log(`service worker: ${files.length} files`);
