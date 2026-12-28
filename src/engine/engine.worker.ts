// File → decoded in chunks → mono 16 kHz → the speech engine and Opus. The whole audio is never in memory as PCM.
import { ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, canEncodeAudio, Input, Output, Quality, WebMOutputFormat } from "mediabunny";
import { appendRaw, trimEmpty, type Paragraph, type RawWord } from "../../shared/transcript.ts";
import { AssetError, download } from "./assets.ts";
import { boot } from "./boot.ts";
import { peakMeter } from "./peaks.ts";
import { modelOf } from "./models.ts";
import type { EngineErrorCode, EngineEvent, FetchJob, Job } from "./protocol.ts";
import { concat, RATE, resampler } from "./resample.ts";
import type { Transcription } from "./speech.ts";

const BITRATE = 24_000;
/** What is heard to know the language. */
const HEAD = 60;
/** Seconds of the compressed copy that are listened to before trusting it. */
const CHECKED = 30;
const send = (e: EngineEvent) => postMessage(e);

class Failure extends Error {
  code: EngineErrorCode;
  constructor(code: EngineErrorCode, detail: string) { super(detail); this.code = code; }
}

onmessage = ({ data }: MessageEvent<Job | FetchJob>) => {
  (data.type === "fetch" ? fetchModel(data) : run(data)).catch((e) => send({
    type: "error",
    code: e instanceof Failure || e instanceof AssetError ? e.code : "engine",
    detail: String(e?.message ?? e),
  }));
};

/** Only the download, to have the model here before it is needed. */
async function fetchModel({ model, threads }: FetchJob) {
  const { kept } = await download(modelOf(model), threads, (done, total) => send({ type: "download", done, total }));
  send({ type: "fetched", kept });
}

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
  let rs: ReturnType<typeof resampler> | null = null, samples = 0, said = 0, loud = 0;

  const feed = async (pcm: Float32Array<ArrayBuffer>) => {
    if (!pcm.length) return;
    peaks.push(pcm);
    if (samples < CHECKED * RATE) for (const v of pcm) loud += v * v;
    await opus?.add(pcm, samples / RATE);
    await speech?.push(pcm);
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
  await speech?.finish();
  let audio = (await opus?.finish()) ?? null;
  // It takes the place of the recording: if this browser made a mute copy, the recording stays
  if (audio && !(await sounds(audio, loud).catch((e) => { console.warn("compressed audio:", e); return false; }))) audio = null;
  send({ type: "done", duration: samples / RATE, peaks: peaks.result(), audio, ms: performance.now() - t0 });
}

/** Whether the copy has about the same energy as the original at the start. */
async function sounds(copy: Blob, expected: number) {
  if (expected < 1e-3) return true; // silence, already in the original
  const track = await new Input({ source: new BlobSource(copy), formats: ALL_FORMATS }).getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) return false;
  let energy = 0;
  for await (const s of new AudioSampleSink(track).samples(0, CHECKED)) {
    const ch = new Float32Array(s.numberOfFrames);
    s.copyTo(ch, { planeIndex: 0, format: "f32-planar" });
    // The decoder may give 48 kHz
    for (const v of ch) energy += (v * v * RATE) / s.sampleRate;
    s.close();
  }
  return energy > expected * 0.1;
}

async function openSpeech(o: NonNullable<Job["asr"]>) {
  const t0 = performance.now(), model = modelOf(o.model);
  const { engine, threads, kept } = await boot(model, o.threads, (done, total) => send({ type: "download", done, total }));
  send({ type: "ready", threads, loadMs: performance.now() - t0, kept });

  let file: Transcription | null = null, paragraphs: Paragraph[] = [];
  let head: Float32Array[] = [], held = 0, wait: Float32Array[] = [], waiting = 0;

  const words = (raw: RawWord[]) => {
    if (!raw.length) return;
    const from = Math.max(0, paragraphs.length - 1);
    paragraphs = appendRaw(paragraphs, raw);
    send({ type: "words", from, paragraphs: trimEmpty(paragraphs.slice(from)) });
  };
  const start = async (lang: string) => {
    file = engine.transcribe(lang, o.tuning);
    for (const c of head) words(await file.push(c));
    head = [];
  };
  const guess = async () => {
    const r = await engine.detect?.(concat(head, held)), lang = r?.lang ?? model.langs[0];
    send({ type: "lang", lang, confidence: r?.confidence ?? 0 });
    await start(lang);
  };
  if (o.lang !== "auto") await start(o.lang);

  // Half a second at a time: decoders give tiny pieces, and each call into the engine has a cost
  const flush = async () => {
    if (!waiting) return;
    const c = concat(wait, waiting);
    wait = []; waiting = 0;
    if (file) return words(await file.push(c));
    head.push(c); held += c.length;
    if (held >= HEAD * RATE) await guess();
  };
  return {
    async push(pcm: Float32Array) { wait.push(pcm); waiting += pcm.length; if (waiting >= RATE / 2) await flush(); },
    async finish() { await flush(); if (!file) await guess(); words(await file!.finish()); },
  };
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
