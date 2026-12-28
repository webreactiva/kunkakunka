import { expect, it } from "vitest";
import { en } from "../src/i18n/en.ts";
import { es } from "../src/i18n/es.ts";

// The types already ask for every key; this looks at what they cannot see
it("has every error and language in both", () => {
  expect(Object.keys(es.errors).sort()).toEqual(Object.keys(en.errors).sort());
  expect(Object.keys(es.langs).sort()).toEqual(Object.keys(en.langs).sort());
  expect([es.limits.length, es.where.length]).toEqual([en.limits.length, en.where.length]);
});
it("counts", () => {
  expect([en.matches(1), en.matches(2), es.words(1), es.words(3)]).toEqual(["1 match", "2 matches", "1 palabra", "3 palabras"]);
});
