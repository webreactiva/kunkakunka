import { expect, it } from "vitest";
import { en } from "../src/i18n/en.ts";
import { es } from "../src/i18n/es.ts";
import { langName } from "../src/i18n/index.ts";

// The types already ask for every key; this looks at what they cannot see
it("has every error in both", () => {
  expect(Object.keys(es.errors).sort()).toEqual(Object.keys(en.errors).sort());
  expect([es.limits.length, es.where.length]).toEqual([en.limits.length, en.where.length]);
});
it("counts", () => {
  expect([en.matches(1), en.matches(2), es.words(1), es.words(3)]).toEqual(["1 match", "2 matches", "1 palabra", "3 palabras"]);
});
it("names languages from their code", () => {
  expect(["en", "es", "it", "pt"].map((l) => langName(l, "en"))).toEqual(["English", "Spanish", "Italian", "Portuguese"]);
  expect(["en", "es", "it", "pt"].map((l) => langName(l, "es"))).toEqual(["Inglés", "Español", "Italiano", "Portugués"]);
  expect(langName("not a code", "en")).toBe("Not a code");
});
