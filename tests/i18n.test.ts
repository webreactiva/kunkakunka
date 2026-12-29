import { expect, it } from "vitest";
import { en } from "../src/i18n/en.ts";
import { es } from "../src/i18n/es.ts";
import { it as italian } from "../src/i18n/it.ts";
import { pt } from "../src/i18n/pt.ts";
import { langName } from "../src/i18n/index.ts";

// The types already ask for every key; this looks at what they cannot see
it.each([["es", es], ["it", italian], ["pt", pt]] as const)("%s has every error, and nothing left in English", (_, m) => {
  expect(Object.keys(m.errors).sort()).toEqual(Object.keys(en.errors).sort());
  expect([m.limits.length, m.where.length]).toEqual([en.limits.length, en.where.length]);
  expect(Object.keys(m.errors).filter((k) => m.errors[k] === en.errors[k])).toEqual([]);
  // Long sentences: a short word can be the same in both
  expect(Object.entries(en).filter(([k, v]) => typeof v === "string" && v.length > 14 && v === m[k as keyof typeof en]).map(([k]) => k)).toEqual([]);
});
it("counts", () => {
  expect([en.matches(1), en.matches(2), es.words(1), es.words(3)]).toEqual(["1 match", "2 matches", "1 palabra", "3 palabras"]);
  expect([italian.words(1), italian.words(3), pt.words(1), pt.words(3)]).toEqual(["1 parola", "3 parole", "1 palavra", "3 palavras"]);
});
it("names languages from their code", () => {
  expect(["en", "es", "it", "pt"].map((l) => langName(l, "en"))).toEqual(["English", "Spanish", "Italian", "Portuguese"]);
  expect(["en", "es", "it", "pt"].map((l) => langName(l, "es"))).toEqual(["Inglés", "Español", "Italiano", "Portugués"]);
  expect(langName("not a code", "en")).toBe("Not a code");
});
