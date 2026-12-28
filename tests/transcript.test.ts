import { describe, expect, it } from "vitest";
import { appendRaw, applyEdits, countMatches, finder, paragraphText, realign, replaceAll, toSrt, trimEmpty, validEdits, type Paragraph } from "../shared/transcript.ts";

const p: Paragraph = [["Uso", 0, 0.3], ["cloth", 0.4, 0.8], ["para", 0.9, 1.1], ["programar.", 1.2, 2]];
const whole = { wholeWord: true, matchCase: false };

describe("appendRaw", () => {
  it("cuts paragraphs at the breaks and joins the words that go together", () => {
    const a = appendRaw([], [{ text: "Hola", start: 0, end: 0.5 }, { text: "\n\n", start: 0.5, end: 0.5, join: true }, { text: "Uno", start: 1, end: 1.2 }]);
    const b = appendRaw(a, [{ text: ",", start: 1.2, end: 1.3, join: true }, { text: "\n\n", start: 2, end: 2, join: true }]);
    expect(trimEmpty(b)).toEqual([[["Hola", 0, 0.5]], [["Uno,", 1, 1.3]]]);
    expect(a[1]).toEqual([["Uno", 1, 1.2]]);
  });
});

describe("realign", () => {
  it("keeps the time of a corrected word", () => expect(realign(p, "Uso Claude para programar.")).toEqual([p[0], ["Claude", 0.4, 0.8], p[2], p[3]]));
  it("shares the time when one word becomes two", () => {
    const r = realign(p, "Uso Claude Code para programar.");
    expect(r.slice(1, 3)).toEqual([["Claude", 0.4, 0.64], ["Code", 0.64, 0.8]]);
  });
  it("puts new words in the gap", () => expect(realign(p, "Uso cloth para programar. Mucho.").at(-1)).toEqual(["Mucho.", 2, 2]));
  it("handles deletions, changes of case and empty text", () => {
    expect(realign(p, "uso para programar")).toEqual([["uso", 0, 0.3], ["para", 0.9, 1.1], ["programar", 1.2, 2]]);
    expect(realign(p, "  ")).toEqual([]);
  });
  it("never goes back in time", () => {
    const words = ["a", "b", "c", "d", "e"];
    for (let k = 0; k < 500; k++) {
      const old: Paragraph = Array.from({ length: 1 + (k % 9) }, (_, i) => [words[(i * 7 + k) % 5], i, i + 0.8]);
      const text = Array.from({ length: 1 + (k % 7) }, (_, i) => words[(i * 3 + k * 5) % 5]);
      const r = realign(old, text.join(" "));
      expect(r.map((w) => w[0])).toEqual(text);
      r.forEach((w, i) => { expect(w[2]).toBeGreaterThanOrEqual(w[1]); if (i) expect(w[1]).toBeGreaterThanOrEqual(r[i - 1][1]); });
    }
  });
});

describe("find and replace", () => {
  it("replaces across the text and keeps untouched paragraphs as they were", () => {
    const other: Paragraph = [["Nada", 3, 4]], re = finder("cloth", whole)!;
    const r = replaceAll([p, other], re, "Claude");
    expect(paragraphText(r[0])).toBe("Uso Claude para programar.");
    expect(r[1]).toBe(other);
  });
  it("respects whole words, accents and symbols", () => {
    const t: Paragraph[] = [[["cloud", 0, 1], ["Cloudflare", 1, 2], ["cloud,", 2, 3], ["añocloud", 3, 4], ["C++", 4, 5]]];
    expect(countMatches(t, finder("cloud", whole)!)).toBe(2);
    expect(countMatches(t, finder("cloud", { wholeWord: false, matchCase: false })!)).toBe(4);
    expect(countMatches(t, finder("c++", whole)!)).toBe(1);
    expect(finder("  ", whole)).toBeNull();
  });
  it("takes $ literally", () => expect(paragraphText(replaceAll([p], finder("cloth", whole)!, "$&")[0])).toBe("Uso $& para programar."));
});

describe("AI edits", () => {
  it("drops the ones that point nowhere", () => {
    const e = [{ p: 0, from: "cloth", to: "Claude" }, { p: 0, from: "clot", to: "x" }, { p: 9, from: "cloth", to: "x" }, { p: 0, from: "para", to: "para" }];
    expect(validEdits([p], e)).toEqual([e[0]]);
  });
  it("applies several to one paragraph", () => {
    const r = applyEdits([p], [{ p: 0, from: "cloth", to: "Claude" }, { p: 0, from: "programar", to: "escribir" }]);
    expect(paragraphText(r[0])).toBe("Uso Claude para escribir.");
    expect(r[0][1]).toEqual(["Claude", 0.4, 0.8]);
  });
});

it("writes subtitles", () => {
  expect(toSrt([p, [["Fin", 3661.5, 3662]]])).toBe("1\n00:00:00,000 --> 00:00:02,000\nUso cloth para programar.\n\n2\n01:01:01,500 --> 01:01:02,000\nFin\n");
});
