// The microphone. Every two seconds the recording goes to IndexedDB, so closing the tab does not lose it.
import { keepAwake } from "./awake.ts";
import { createAtom } from "@tanstack/react-store";
import { createNote, db } from "./store.ts";

export interface RecorderState { phase: "off" | "starting" | "on" | "paused"; seconds: number; levels: number[] }
const OFF: RecorderState = { phase: "off", seconds: 0, levels: [] };
export const recorder = createAtom<RecorderState>(OFF);

const MIMES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
export const BARS = 84;
let session: { stop(keep: boolean): Promise<Blob | null>; pause(): void; resume(): void; startedAt: number; id: string; unlock(): void } | null = null;

/** `onCut`: it ends by itself, because of a call or because it reached `max` seconds (0: no limit). */
export async function startRecording(onCut: () => void, max = 0) {
  if (recorder.get().phase !== "off") return;
  recorder.set({ ...OFF, phase: "starting" });
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    recorder.set(OFF);
    throw new Error((e as DOMException).name === "NotFoundError" ? "micMissing" : "micDenied");
  }
  const id = `${Date.now()}`, startedAt = Date.now(), d = await db();
  const mimeType = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 48_000 });
  let i = 0, writes = Promise.resolve<unknown>(undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = ({ data }) => {
    if (!data.size) return;
    chunks.push(data);
    const n = i++;
    writes = writes.then(() => d.put("recording", data, [id, n])).catch((e) => console.warn("recording not backed up:", e));
  };

  const ctx = new AudioContext(), an = ctx.createAnalyser(), buf = new Float32Array(8192);
  an.fftSize = 8192; // at 48 kHz, 170 ms: no sound falls between two looks
  ctx.createMediaStreamSource(stream).connect(an);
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
    recorder.set({ phase: "on", seconds: seconds(), levels: [...recorder.get().levels, Math.max(0, Math.min(100, Math.round(1.7 * (20 * Math.log10(rms + 1e-9) + 60))))].slice(-BARS) });
  }, 100);

  // A call, or the microphone unplugged: what there is becomes a note
  stream.getAudioTracks()[0].onended = onCut;
  rec.start(2000);
  recorder.set({ ...OFF, phase: "on" });
  session = {
    id, startedAt, unlock: () => unlock(),
    pause() { before = seconds(); rec.pause(); recorder.set({ ...recorder.get(), phase: "paused" }); },
    resume() { since = performance.now(); rec.resume(); recorder.set({ ...recorder.get(), phase: "on" }); },
    async stop(keep) {
      clearInterval(tick);
      if (rec.state !== "inactive") await new Promise((ok) => { rec.onstop = ok; rec.stop(); });
      stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
      await ctx.close(); await writes; awake();
      return keep && chunks.length ? new Blob(chunks, { type: rec.mimeType.split(";")[0] }) : null;
    },
  };
}
export const pauseRecording = () => session?.pause();
export const resumeRecording = () => session?.resume();

const clear = async (id: string) => (await db()).delete("recording", IDBKeyRange.bound([id, 0], [id, Infinity]));

/** Ends the recording. Returns the id of its note, or null if it was discarded. */
export async function stopRecording(keep: boolean): Promise<string | null> {
  const s = session;
  if (!s) return null;
  session = null;
  const blob = await s.stop(keep);
  const id = blob && (await createNote(blob, "", s.startedAt));
  await clear(s.id);
  s.unlock();
  recorder.set(OFF);
  return id;
}

/** Recordings that a closed tab or a crash left halfway. */
export async function recoverRecordings(): Promise<string[]> {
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
