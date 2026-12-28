// PNG icons from public/icon.svg, with the Chromium of Playwright.
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
const svg = await readFile("public/icon.svg", "utf8"), b = await chromium.launch(), p = await b.newPage();
for (const size of [180, 192, 512]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw}</style>${svg}`);
  await p.screenshot({ path: `public/icon-${size}.png` });
}
await b.close();
