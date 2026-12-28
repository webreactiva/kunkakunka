// PNG icons and the images an iPhone shows while the app opens (shared/startup.json), from public/icon.svg, with the Chromium of Playwright.
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
// The SVG is cropped for the tab of the browser; phones cut the edges, so theirs has the whole margin
const svg = (await readFile("public/icon.svg", "utf8")).replace("64 64 384 384", "0 0 512 512"), b = await chromium.launch(), p = await b.newPage();
for (const size of [180, 192, 512]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw}</style>${svg}`);
  await p.screenshot({ path: `public/icon-${size}.png` });
}
// The same as src/ui/Splash.tsx, so that nothing moves when the page comes
await mkdir("public/startup", { recursive: true });
const font = (await readFile("node_modules/@fontsource/departure-mono/files/departure-mono-latin-400-normal.woff2")).toString("base64");
const path = svg.match(/fill="#17160f" d="([^"]+)"/)[1];
for (const [width, height, deviceScaleFactor] of JSON.parse(await readFile("shared/startup.json", "utf8")))
  for (const [name, back, ink] of [["light", "#ffd21f", "#17160f"], ["dark", "#0c0b08", "#ffd21f"]]) {
    const q = await b.newPage({ viewport: { width, height }, deviceScaleFactor });
    await q.setContent(`<style>@font-face{font-family:D;src:url(data:font/woff2;base64,${font})}body{margin:0;display:grid;align-content:center;justify-items:center;gap:22px;height:100vh;background:${back};color:${ink};font:22px/1 D}svg{width:128px;fill:${ink}}</style><svg viewBox="96 128 320 256" shape-rendering="crispEdges"><path d="${path}"/></svg>kunkakunka`);
    await q.evaluate(() => document.fonts.ready);
    await q.screenshot({ path: `public/startup/${width}x${height}@${deviceScaleFactor}-${name}.png` });
    await q.close();
  }
await b.close();
