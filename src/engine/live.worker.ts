// Text while recording. It is a draft: the whole recording is transcribed again at the end, with more context.
import { appendRaw, trimEmpty, type Paragraph, type RawWord } from "../../shared/transcript.ts";
import { boot } from "./boot.ts";
import { SPEECH_LANGS, type LiveEvent, type LiveJob, type SpeechLang } from "./protocol.ts";
import { RATE, resampler } from "./resample.ts";
import { concat, type TinyAsr } from "./tinyasr.ts";

// The language first: it takes a tenth of a second, and writing in the wrong one costs much more. It is asked at 2 s and each
// second after that, until it is sure or says the same twice; and once more at 10 s, with more to hear.
const SURE = 0.6, FIRST = 2, LAST = 10;
const send = (e: LiveEvent) => postMessage(e);

let engine: Awaited<ReturnType<typeof boot>> | null = null, session: ReturnType<TinyAsr["listen"]> | null = null, rs: ReturnType<typeof resampler>;
let lang: SpeechLang, paragraphs: Paragraph[] = [], open = "", heard = 0;
// The beginning is kept until the language is sure, to hear it again in the right one
let head: Float32Array[] | null = [], next = FIRST, last = "";
const early: Float32Array<ArrayBuffer>[] = [];

onmessage = async ({ data }: MessageEvent<LiveJob>) => {
  try {
    if (data.type === "pcm") return engine ? hear(rs.push(data.pcm)) : void early.push(data.pcm);
    const e = await boot(data.threads, () => {});
    rs = resampler(data.rate); lang = data.lang; engine = e;
    send({ type: "ready" });
    for (const c of early.splice(0)) hear(rs.push(c));
  } catch (e) { send({ type: "error", detail: String(e) }); }
};

function hear(pcm: Float32Array) {
  heard += pcm.length;
  head?.push(pcm);
  if (session) take(pcm);
  if (head && heard >= next * RATE) language();
  send({ type: "text", paragraphs: trimEmpty(paragraphs), open, heard: heard / RATE, lang });
}

const say = (w: RawWord[]) => trimEmpty(appendRaw([], w)).flat().map((x) => x[0]).join(" ");
function take(pcm: Float32Array) {
  for (const n of session!.push(pcm)) {
    if (n.type === "commit") { paragraphs = appendRaw(paragraphs, n.words); open = ""; }
    else if (n.type === "partial") open = say([...n.open, ...n.tail]);
  }
}

function language() {
  const { x, lid, vad } = engine!, r = x.detect(lid, vad, concat(head!, heard), SPEECH_LANGS), sure = !!r && r.confidence >= SURE, end = heard >= LAST * RATE;
  const pick = (r && (sure || (!session && (end || r.lang === last))) ? r.lang : lang) as SpeechLang;
  if (session ? pick !== lang : sure || end || (r && r.lang === last)) {
    lang = pick;
    session?.free(); session = x.listen(lang);
    paragraphs = []; open = "";
    for (const c of head!) take(c);
  }
  last = r?.lang ?? "";
  next = session ? LAST : next + 1;
  if (end) head = null;
}
