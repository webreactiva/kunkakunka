// The transcript: paragraphs of words, each word with its place in the audio. Editing the text keeps the times.

/** [text, start, end], in seconds. */
export type Word = [text: string, start: number, end: number];
export type Paragraph = Word[];

export const paragraphText = (p: Paragraph) => p.map((w) => w[0]).join(" ");
export const plainText = (ps: Paragraph[]) => ps.map(paragraphText).join("\n\n");

/** Each paragraph with the time it starts. */
export const toTimed = (ps: Paragraph[]) => ps.map((p) => `[${hms(p[0][1])}] ${paragraphText(p)}`).join("\n\n");
/** 00:00:00 */
export const hms = (s: number) => [s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");

/** What a speech engine returns. `join`: it goes on the word before, without a space. A blank text ends the paragraph. */
export interface RawWord { text: string; start: number; end: number; join?: boolean }

/** For an engine that gives sentences without the times of their words: they share the sentence's, by their length. */
export const spreadText = (text: string, from: number, to: number): RawWord[] =>
  spread(text.split(/\s+/).filter(Boolean), from, to).map(([t, start, end]) => ({ text: t, start, end }));

/** Adds a piece of an engine's output to the paragraphs (the last one may still be open). */
export function appendRaw(ps: Paragraph[], words: RawWord[]): Paragraph[] {
  const out = ps.length ? [...ps.slice(0, -1), [...ps[ps.length - 1]]] : [[]];
  for (const w of words) {
    const text = w.text.trim();
    const last = out[out.length - 1];
    if (!text) { if (last.length) out.push([]); continue; }
    const prev = last[last.length - 1];
    if (w.join && prev) last[last.length - 1] = [prev[0] + text, prev[1], round(w.end)];
    else last.push([text, round(w.start), round(w.end)]);
  }
  return out;
}

export const trimEmpty = (ps: Paragraph[]) => ps.filter((p) => p.length);
const round = (s: number) => Math.round(s * 100) / 100;

const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") || s;

/** Gives an edited paragraph its times back: words that stay keep theirs, new ones share the gap they fill. */
export function realign(old: Paragraph, text: string): Paragraph {
  const next = text.split(/\s+/).filter(Boolean);
  if (!old.length || !next.length) return [];
  const a = old.map((w) => key(w[0])), b = next.map(key);
  let s = 0, ea = a.length, eb = b.length;
  while (s < ea && s < eb && a[s] === b[s]) s++;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }

  // Longest common subsequence of what is left in the middle
  const n = ea - s, m = eb - s, W = m + 1;
  const pairs: [number, number][] = [];
  for (let i = 0; i < s; i++) pairs.push([i, i]);
  if (n && m && n * m <= 4_000_000) {
    const t = new Uint16Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      t[i * W + j] = a[s + i] === b[s + j] ? t[(i + 1) * W + j + 1] + 1 : Math.max(t[(i + 1) * W + j], t[i * W + j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[s + i] === b[s + j]) pairs.push([s + i++, s + j++]);
      else if (t[(i + 1) * W + j] >= t[i * W + j + 1]) i++;
      else j++;
    }
  }
  for (let i = 0; ea + i < a.length; i++) pairs.push([ea + i, eb + i]);
  pairs.push([a.length, b.length]);

  const out: Paragraph = [];
  let i = 0, j = 0;
  for (const [pi, pj] of pairs) {
    if (pj > j) {
      const from = pi > i ? old[i][1] : i > 0 ? old[i - 1][2] : old[0][1];
      const to = pi > i ? old[pi - 1][2] : pi < old.length ? old[pi][1] : old[old.length - 1][2];
      out.push(...spread(next.slice(j, pj), from, Math.max(from, to)));
    }
    if (pi < old.length) out.push([next[pj], old[pi][1], old[pi][2]]);
    i = pi + 1; j = pj + 1;
  }
  return out;
}

function spread(words: string[], from: number, to: number): Word[] {
  const total = words.reduce((n, w) => n + w.length, 0);
  let at = 0;
  return words.map((w) => {
    const start = from + ((to - from) * at) / total;
    at += w.length;
    return [w, round(start), round(from + ((to - from) * at) / total)];
  });
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface FindOptions { wholeWord: boolean; matchCase: boolean }

export function finder(query: string, o: FindOptions): RegExp | null {
  const q = query.trim();
  if (!q) return null;
  const body = q.split(/\s+/).map(escapeRe).join("\\s+");
  const edge = (c: string) => (o.wholeWord && /[\p{L}\p{N}]/u.test(c) ? "(?:^|(?<=[^\\p{L}\\p{N}]))" : "");
  const end = o.wholeWord && /[\p{L}\p{N}]/u.test(q[q.length - 1]) ? "(?![\\p{L}\\p{N}])" : "";
  return new RegExp(edge(q[0]) + body + end, o.matchCase ? "gu" : "giu");
}

export const countMatches = (ps: Paragraph[], re: RegExp) =>
  ps.reduce((n, p) => n + (paragraphText(p).match(re)?.length ?? 0), 0);

export function replaceAll(ps: Paragraph[], re: RegExp, by: string): Paragraph[] {
  return ps.map((p) => {
    const text = paragraphText(p), next = text.replace(re, () => by);
    return next === text ? p : realign(p, next);
  }).filter((p) => p.length);
}

/** One correction: in paragraph p, change `from` (exact text) to `to`. */
export interface Edit { p: number; from: string; to: string }

/** Keeps only the edits that point at text that is really there and change something. */
export const validEdits = (ps: Paragraph[], edits: Edit[]) => edits.filter((e) =>
  Number.isInteger(e.p) && ps[e.p] && e.from?.trim() && typeof e.to === "string" && e.from !== e.to
  && finder(e.from, { wholeWord: true, matchCase: true })!.test(paragraphText(ps[e.p])));

export function applyEdits(ps: Paragraph[], edits: Edit[]): Paragraph[] {
  const text = new Map<number, string>();
  for (const e of edits) {
    // Only the first match: the same slip twice in a paragraph comes as two edits
    const re = new RegExp(finder(e.from, { wholeWord: true, matchCase: true })!.source, "u");
    text.set(e.p, (text.get(e.p) ?? paragraphText(ps[e.p])).replace(re, () => e.to));
  }
  return ps.map((p, i) => (text.has(i) ? realign(p, text.get(i)!) : p)).filter((p) => p.length);
}

const stamp = (s: number) => {
  const ms = Math.round(s * 1000), z = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${z(Math.floor(ms / 3_600_000))}:${z(Math.floor(ms / 60_000) % 60)}:${z(Math.floor(ms / 1000) % 60)},${z(ms % 1000, 3)}`;
};

/** Subtitles: up to two lines of 42 characters and 6 seconds, cut at the end of a sentence when there is one. */
export function toSrt(ps: Paragraph[]): string {
  const cues: Word[][] = [];
  for (const p of ps) {
    let cue: Word[] = [];
    for (const w of p) {
      const chars = cue.reduce((n, x) => n + x[0].length + 1, 0) + w[0].length;
      if (cue.length && (chars > 84 || w[2] - cue[0][1] > 6)) { cues.push(cue); cue = []; }
      cue.push(w);
      if (/[.?!…]$/.test(w[0])) { cues.push(cue); cue = []; }
    }
    if (cue.length) cues.push(cue);
  }
  return cues.map((c, i) => `${i + 1}\n${stamp(c[0][1])} --> ${stamp(c[c.length - 1][2])}\n${twoLines(paragraphText(c))}\n`).join("\n");
}

function twoLines(s: string) {
  if (s.length <= 42) return s;
  let best = -1;
  for (let i = s.indexOf(" "); i > 0; i = s.indexOf(" ", i + 1))
    if (best < 0 || Math.abs(i - s.length / 2) < Math.abs(best - s.length / 2)) best = i;
  return best < 0 ? s : `${s.slice(0, best)}\n${s.slice(best + 1)}`;
}
