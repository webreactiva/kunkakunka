import { afterEach, expect, it } from "vitest";
import { spreadText } from "../shared/transcript.ts";
import { ENGINES, engineOf } from "../src/engine/engines.ts";
import { modelOf, models } from "../src/engine/models.ts";
import type { SpeechModel } from "../src/engine/speech.ts";

afterEach(() => { globalThis.speechForTests = undefined; });

it("every model says what the app needs to know", () => {
  const all = models(), once = (f: (m: SpeechModel) => string) => expect(new Set(all.map(f)).size).toBe(all.length);
  once((m) => m.id);
  // Two models with the same one would share, and delete, their files
  once((m) => m.manifest.version);
  for (const m of all) {
    expect(ENGINES).toHaveProperty(m.engine);
    expect(m.manifest.version).toMatch(/^[\w.-]+$/);
    expect(m.langs.length).toBeGreaterThan(0);
    for (const l of m.langs) expect(() => new Intl.DisplayNames("en", { type: "language" }).of(l)).not.toThrow();
    for (const threads of [1, 4]) for (const n of m.needs(threads)) expect(m.manifest.files).toHaveProperty([n]);
    for (const f of Object.values(m.manifest.files)) {
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  }
});
it("tinyasr stays where people already have it downloaded", () => {
  expect([models()[0].id, models()[0].manifest.version]).toEqual(["tinyasr", "39021c53"]);
});
it("a choice that no longer exists gives the first model", () => {
  expect([modelOf("gone").id, modelOf(null).id]).toEqual(["tinyasr", "tinyasr"]);
});
it("another engine can be put next to it", async () => {
  const start = async () => ({ transcribe: () => ({ push: () => [], finish: () => [] }) });
  globalThis.speechForTests = { models: [{ ...models()[0], id: "other", engine: "other" }], engines: { other: async () => start } };
  expect(models().map((m) => m.id)).toEqual(["tinyasr", "other"]);
  expect(await engineOf(modelOf("other"))).toBe(start);
});
it("spreads the words of a sentence over its time", () => {
  const w = spreadText(" one  three ", 30, 34);
  expect(w.map((x) => x.text)).toEqual(["one", "three"]);
  expect([w[0].start, w[1].end]).toEqual([30, 34]);
  expect(w[0].end).toBe(w[1].start);
});
