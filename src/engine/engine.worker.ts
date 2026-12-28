// File → decoded in chunks → mono 16 kHz → tinyasr and Opus. The whole audio is never in memory as PCM.
import { ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, canEncodeAudio, Input, Output, Quality, WebMOutputFormat } from "mediabunny";
import { appendRaw, trimEmpty, type Paragraph, type RawWord } from "../../shared/transcript.ts";
import { AssetError, loadAssets } from "./assets.ts";
import { peakMeter } from "./peaks.ts";
import { SPEECH_LANGS, type EngineErrorCode, type EngineEvent, type Job, type SpeechLang } from "./protocol.ts";
import { RATE, resampler } from "./resample.ts";
import { TinyAsr } from "./tinyasr.ts";

const BITRATE = 24_000;
const LID_SECONDS = 60;
const send = (e: EngineEvent) => postMessage(e);

class Failure extends Error {
  code: EngineErrorCode;
  constructor(code: EngineErrorCode, detail: string) { super(detail); this.code = code; }
}

onmessage = ({ data }: MessageEvent<Job>) => {
  run(data).catch((e) => send({
    type: "error",
    code: e instanceof Failure || e instanceof AssetError ? e.code : "engine",
    detail: String(e?.message ?? e),
  }));
};

async function run({ source, asr, encode }: Job) {
  const t0 = performance.now();
  // Open the file first: no point in downloading a model for something we cannot read
  const input = new Input({ source: new BlobSource(source), formats: ALL_FORMATS });
  if (!(await input.canRead())) throw new Failure("format", source.type);
  const track = await input.getPrimaryAudioTrack();
  if (!track) throw new Failure("no-audio", source.type);
  if (!(await track.canDecode())) throw new Failure("format", String(await track.getCodec()));
  const duration = (await input.getDurationFromMetadata().catch(() => null)) || (await track.computeDuration());

  // A few seconds more: a recording that is stopped at the limit goes a little over it
  const long = !!asr?.maxSeconds && (duration ?? Infinity) > asr.maxSeconds + 5;
  if (long) send({ type: "too-long" });
  const speech = asr && !long ? await openSpeech(asr) : null;
  const opus = encode ? await openOpus() : null;
  const peaks = peakMeter();
  let rs: ReturnType<typeof resampler> | null = null, samples = 0, said = 0;

  const feed = async (pcm: Float32Array<ArrayBuffer>) => {
    if (!pcm.length) return;
    peaks.push(pcm);
    await opus?.add(pcm, samples / RATE);
    speech?.push(pcm);
    samples += pcm.length;
  };

  for await (const s of new AudioSampleSink(track).samples()) {
    const mono = new Float32Array(s.numberOfFrames), ch = new Float32Array(s.numberOfFrames);
    for (let c = 0; c < s.numberOfChannels; c++) {
      s.copyTo(ch, { planeIndex: c, format: "f32-planar" });
      for (let i = 0; i < mono.length; i++) mono[i] += ch[i] / s.numberOfChannels;
    }
    rs ??= resampler(s.sampleRate);
    const at = s.timestamp;
    s.close();
    await feed(rs.push(mono));
    if (at - said > 1 && duration) { said = at; send({ type: "progress", done: Math.min(0.99, at / duration) }); }
  }
  if (rs) await feed(rs.flush());
  if (!samples) throw new Failure("no-audio", "empty track");
  speech?.finish();
  const audio = (await opus?.finish()) ?? null;
  send({ type: "done", duration: samples / RATE, peaks: peaks.result(), audio, ms: performance.now() - t0 });
}

async function openSpeech(o: NonNullable<Job["asr"]>) {
  const t0 = performance.now();
  const boot = async (threads: number) => {
    const a = await loadAssets(threads, (done, total) => send({ type: "download", done, total }));
    const x = await TinyAsr.create(a.wasm, threads);
    x.load(a.model, a.vad, a.para);
    return { x, lid: a.lid, vad: a.vad };
  };
  // Threads can fail for reasons nobody can check beforehand: one thread always works
  const { x, lid, vad } = await boot(o.threads).catch((e) => {
    if (o.threads === 1 || e instanceof AssetError) throw e;
    console.warn("one thread:", e);
    return boot(1);
  });
  send({ type: "ready", threads: x.threads, loadMs: performance.now() - t0 });

  let file: ReturnType<TinyAsr["open"]> | null = null, paragraphs: Paragraph[] = [];
  let head: Float32Array[] = [], held = 0, wait: Float32Array[] = [], waiting = 0;

  const words = (raw: RawWord[]) => {
    if (!raw.length) return;
    const from = Math.max(0, paragraphs.length - 1);
    paragraphs = appendRaw(paragraphs, raw);
    send({ type: "words", from, paragraphs: trimEmpty(paragraphs.slice(from)) });
  };
  const start = (lang: SpeechLang) => {
    file = x.open(lang, o.beam);
    for (const c of head) words(file.push(c));
    head = [];
  };
  const guess = () => {
    const r = x.detect(lid, vad, concat(head, held), SPEECH_LANGS);
    const lang = (r?.lang ?? "en") as SpeechLang;
    send({ type: "lang", lang, confidence: r?.confidence ?? 0 });
    start(lang);
  };
  if (o.lang !== "auto") start(o.lang);

  // Half a second at a time: decoders give tiny pieces, and each call into WebAssembly has a cost
  const flush = () => {
    if (!waiting) return;
    const c = concat(wait, waiting);
    wait = []; waiting = 0;
    if (file) return words(file.push(c));
    head.push(c); held += c.length;
    if (held >= LID_SECONDS * RATE) guess();
  };
  return {
    push(pcm: Float32Array) { wait.push(pcm); waiting += pcm.length; if (waiting >= RATE / 2) flush(); },
    finish() { flush(); if (!file) guess(); words(file!.finish()); },
  };
}

function concat(parts: Float32Array[], n: number) {
  const out = new Float32Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Speech at 24 kbps: about 11 MB an hour. Null where the browser cannot encode Opus. */
async function openOpus() {
  const quality = new Quality({ bitrate: BITRATE });
  if (!(await canEncodeAudio("opus", { numberOfChannels: 1, sampleRate: RATE, quality }).catch(() => false))) return null;
  const target = new BufferTarget(), out = new Output({ format: new WebMOutputFormat(), target });
  const src = new AudioSampleSource({ codec: "opus", quality });
  out.addAudioTrack(src);
  await out.start();
  return {
    async add(data: Float32Array<ArrayBuffer>, timestamp: number) {
      const s = new AudioSample({ data, format: "f32", numberOfChannels: 1, sampleRate: RATE, timestamp });
      await src.add(s);
      s.close();
    },
    async finish() { await out.finalize(); return new Blob([target.buffer!], { type: "audio/webm" }); },
  };
}
