// Text while recording. It is a draft: the whole recording is transcribed again at the end, with more context.
import { appendRaw, trimEmpty, type Paragraph, type RawWord } from "../../shared/transcript.ts";
import { boot } from "./boot.ts";
import { modelOf } from "./models.ts";
import type { LiveEvent, LiveJob } from "./protocol.ts";
import { concat, RATE, resampler } from "./resample.ts";
import type { Engine, Session } from "./speech.ts";

// The language first: it takes a tenth of a second, and writing in the wrong one costs much more. It is asked at 2 s and each
// second after that, until it is sure or says the same twice; and once more at 10 s, with more to hear.
const SURE = 0.6, FIRST = 2, LAST = 10;
const send = (e: LiveEvent) => postMessage(e);

let engine: Engine, session: Session | null = null, rs: ReturnType<typeof resampler>;
let lang: string, paragraphs: Paragraph[] = [], open = "", heard = 0;
// The beginning is kept until the language is sure, to hear it again in the right one
let head: Float32Array[] | null = [], next = FIRST, last = "";
// One message at a time, in order: the engine may take a while to start and to answer
let turn: Promise<unknown> = Promise.resolve();
onmessage = ({ data }: MessageEvent<LiveJob>) => {
  turn = turn.then(() => (data.type === "pcm" ? hear(rs.push(data.pcm)) : start(data)));
  turn.catch((e) => send({ type: "error", detail: String(e) }));
};

async function start(j: Extract<LiveJob, { type: "start" }>) {
  ({ engine } = await boot(modelOf(j.model), j.threads, () => {}));
  rs = resampler(j.rate); lang = j.lang;
  // Nothing to be sure of: it writes from the first moment
  if (!engine.detect) { session = engine.listen!(lang); head = null; }
  send({ type: "ready" });
}

async function hear(pcm: Float32Array) {
  heard += pcm.length;
  head?.push(pcm);
  if (session) await take(pcm);
  if (head && heard >= next * RATE) await language();
  send({ type: "text", paragraphs: trimEmpty(paragraphs), open, heard: heard / RATE, lang });
}

const say = (w: RawWord[]) => trimEmpty(appendRaw([], w)).flat().map((x) => x[0]).join(" ");
async function take(pcm: Float32Array) {
  const n = await session!.push(pcm);
  if (n.words.length) paragraphs = appendRaw(paragraphs, n.words);
  if (n.open) open = say(n.open);
}

async function language() {
  const r = await engine.detect!(concat(head!, heard)), sure = !!r && r.confidence >= SURE, end = heard >= LAST * RATE;
  const pick = r && (sure || (!session && (end || r.lang === last))) ? r.lang : lang;
  if (session ? pick !== lang : sure || end || (r && r.lang === last)) {
    lang = pick;
    session?.free(); session = engine.listen!(lang);
    paragraphs = []; open = "";
    for (const c of head!) await take(c);
  }
  last = r?.lang ?? "";
  next = session ? LAST : next + 1;
  if (end) head = null;
}
