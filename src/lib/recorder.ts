// The microphone. Every two seconds the recording goes to IndexedDB, so closing the tab does not lose it.
import { keepAwake } from "./awake.ts";
import { createAtom } from "@tanstack/react-store";
import { createNote, db } from "./store.ts";
import { isApple, soundFor } from "./session.ts";
import mic from "../engine/mic.worklet.ts?worker&url";

export interface RecorderState { /** `unsaved`: it has ended, and there was no way to keep it. */ phase: "off" | "starting" | "on" | "paused" | "unsaved"; /** This device has no room for the copy that is made meanwhile. */ risk?: boolean; seconds: number; /** Loudness of the last moments, in decibels: 0 is the most there can be. */ levels: number[] }
const OFF: RecorderState = { phase: "off", seconds: 0, levels: [] };
export const recorder = createAtom<RecorderState>(OFF);

const MIMES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
export const BARS = 84;
let session: { stop(): Promise<Blob | null>; pause(): void; resume(): void; startedAt: number; id: string; unlock(): void } | null = null;

/**
 * `onCut`: it ends by itself, because of a call or because it reached `max` seconds (0: no limit).
 * `hear`: gets the samples too, for the text that is written meanwhile.
 */
export async function startRecording(onCut: () => void, max = 0, hear?: Promise<((pcm: Float32Array<ArrayBuffer>, rate: number) => void) | null>) {
  if (recorder.get().phase !== "off") return;
  recorder.set({ ...OFF, phase: "starting" });
  soundFor("play-and-record");
  // Before any wait: Safari only lets sound start within the tap itself. Later, it would stay suspended: a flat wave and no text
  const ctx = new AudioContext(), wake = () => { if (ctx.state !== "running" && ctx.state !== "closed") void ctx.resume().catch(() => {}); };
  wake();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    recorder.set(OFF);
    void ctx.close();
    soundFor("playback");
    throw new Error((e as DOMException).name === "NotFoundError" ? "micMissing" : "micDenied");
  }
  const id = `${Date.now()}`, startedAt = Date.now();
  // Safari has learnt to record WebM, but it does not always play it
  const mimeType = (isApple() ? ["audio/mp4", ...MIMES] : MIMES).find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 48_000 });
  let i = 0, writes = Promise.resolve<unknown>(undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = ({ data }) => {
    if (!data.size) return;
    chunks.push(data);
    const n = i++;
    writes = writes.then(async () => (await db()).put("recording", data, [id, n])).catch((e) => { console.warn("recording not backed up:", e); recorder.set({ ...recorder.get(), risk: true }); });
  };

  const an = ctx.createAnalyser(), buf = new Float32Array(8192);
  an.fftSize = 8192; // at 48 kHz, 170 ms: no sound falls between two looks
  const from = ctx.createMediaStreamSource(stream);
  // To a muted exit: a browser may not run what goes nowhere
  const mute = ctx.createGain();
  mute.gain.value = 0;
  from.connect(an).connect(mute).connect(ctx.destination);
  // With the microphone open Safari allows it, if it did not before; and a call or another app can suspend it halfway
  wake();
  ctx.onstatechange = wake;
  // Whatever happens here, the recording goes on
  void hear?.then(async (f) => {
    if (!f) return;
    await ctx.audioWorklet.addModule(mic);
    const node = new AudioWorkletNode(ctx, "mic");
    node.port.onmessage = ({ data }) => { if (rec.state === "recording") f(data, ctx.sampleRate); };
    from.connect(node).connect(mute);
  }).catch((e) => console.warn("live text:", e));
  const awake = keepAwake();
  let unlock = () => {};
  void navigator.locks?.request(`recording:${id}`, () => new Promise<void>((ok) => { unlock = ok; }));
  let before = 0, since = performance.now();
  const seconds = () => before + (rec.state === "recording" ? (performance.now() - since) / 1000 : 0);
  const tick = setInterval(() => {
    if (rec.state !== "recording") return;
    if (max && seconds() >= max) return onCut();
    an.getFloatTimeDomainData(buf);
    const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);
    recorder.set({ ...recorder.get(), phase: "on", seconds: seconds(), levels: [...recorder.get().levels, Math.round(20 * Math.log10(rms + 1e-9))].slice(-BARS) });
  }, 100);

  // A call, the microphone unplugged, or a recorder that gives up: what there is becomes a note
  rec.onerror = rec.onstop = onCut;
  stream.getAudioTracks()[0].onended = onCut;
  rec.start(2000);
  recorder.set({ ...OFF, phase: "on" });
  let ended: Promise<Blob | null> | undefined;
  const end = async () => {
      clearInterval(tick);
      from.disconnect(); // and until here `from` is in use: a browser could collect it and cut the sound
      ctx.onstatechange = null;
      rec.onerror = rec.onstop = null;
      if (rec.state !== "inactive") await new Promise((ok) => { rec.onstop = ok; rec.stop(); });
      stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
      await ctx.close(); soundFor("playback"); await writes; awake();
      return chunks.length ? new Blob(chunks, { type: rec.mimeType.split(";")[0] }) : null;
  };
  session = {
    id, startedAt, unlock: () => unlock(),
    pause() { before = seconds(); rec.pause(); recorder.set({ ...recorder.get(), phase: "paused" }); },
    resume() { since = performance.now(); rec.resume(); recorder.set({ ...recorder.get(), phase: "on" }); },
    stop: () => (ended ??= end()),
  };
}
export const pauseRecording = () => session?.pause();
export const resumeRecording = () => session?.resume();

const clear = async (id: string) => (await db()).delete("recording", IDBKeyRange.bound([id, 0], [id, Infinity]));

/** The audio of a recording that could not be kept, to save it somewhere else. */
export const unsavedAudio = async () => (await session?.stop()) ?? null;

let ending = false;
/** Ends the recording. Returns the id of its note, or null if it was discarded. If it cannot be kept it fails, and can be tried again. */
export async function stopRecording(keep: boolean): Promise<string | null> {
  const s = session;
  if (!s || ending) return null;
  ending = true;
  try {
    const blob = await s.stop(), id = keep && blob ? await createNote(blob, "", s.startedAt) : null;
    session = null;
    await clear(s.id).catch((e) => console.warn("recording:", e));
    s.unlock();
    recorder.set(OFF);
    return id;
  } catch (e) {
    recorder.set({ ...recorder.get(), phase: "unsaved" });
    throw e;
  } finally { ending = false; }
}

/** Recordings that a closed tab or a crash left halfway. */
export const recoverRecordings = (): Promise<string[]> => (navigator.locks ? navigator.locks.request("recover", recover) : recover());
async function recover(): Promise<string[]> {
  const d = await db(), parts = new Map<string, Blob[]>();
  // Another tab may be recording right now: its lock says so
  const live = new Set((await navigator.locks?.query())?.held?.map((l) => l.name));
  for (const key of await d.getAllKeys("recording")) {
    if (live.has(`recording:${key[0]}`)) continue;
    const b = await d.get("recording", key);
    if (b) parts.set(key[0], [...(parts.get(key[0]) ?? []), b]);
  }
  const out: string[] = [];
  for (const [id, blobs] of parts) {
    out.push(await createNote(new Blob(blobs, { type: blobs[0].type.split(";")[0] }), "", Number(id)));
    await clear(id);
  }
  return out;
}
