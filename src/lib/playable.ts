// The same sound in a format that this browser is sure to play. Safari may say nothing and stay mute with Opus inside WebM when it
// comes from the page itself (https://bugs.webkit.org/show_bug.cgi?id=245428), so there it is not even tried.
import { ALL_FORMATS, BlobSource, BufferTarget, canEncodeAudio, Conversion, Input, Mp4OutputFormat, Output, Quality, StreamTarget, WavOutputFormat, type ConversionAudioOptions } from "mediabunny";

/** What AAC takes to sound like the 24 kbps of Opus. */
export const AAC = { codec: "aac", quality: new Quality({ bitrate: 48_000 }), numberOfChannels: 1, sampleRate: 16_000 } as const;
export const canAac = () => canEncodeAudio("aac", AAC).catch(() => false);
/** A WAV has nothing that can fail, but it takes 2 MB a minute. Up to here it goes first; if there is no AAC, up to three times as long. */
const SHORT = 600;

export type Way = "aac" | "wav" | "opus-mp4";
export async function convert(b: Blob, way: Way, onProgress?: (p: number) => void): Promise<Blob> {
  const input = new Input({ source: new BlobSource(b), formats: ALL_FORMATS }), memory = new BufferTarget(), wav: Uint8Array<ArrayBuffer>[] = [];
  let parts: Blob[] = [], at = 0;
  // A WAV goes to the browser in pieces, so it is never whole in the memory of the page. Its header is corrected at the end
  const stream = new StreamTarget(new WritableStream({ write({ data, position }) {
    if (position === at) { wav.push(data.slice() as Uint8Array<ArrayBuffer>); at += data.length; if (wav.length > 64) parts.push(new Blob(wav.splice(0))); } else {
      parts.push(new Blob(wav.splice(0)));
      const all = new Blob(parts);
      parts = [all.slice(0, position), new Blob([data.slice() as Uint8Array<ArrayBuffer>]), all.slice(position + data.length)];
    }
  } }));
  const audio: ConversionAudioOptions = way === "aac" ? AAC : way === "wav" ? { codec: "pcm-s16", numberOfChannels: 1, sampleRate: 16_000 } : {};
  const c = await Conversion.init({ input, video: { discard: true }, audio, showWarnings: false, output: way === "wav" ? new Output({ format: new WavOutputFormat(), target: stream }) : new Output({ format: new Mp4OutputFormat(), target: memory }) });
  if (!c.isValid) throw new Error(`this audio cannot be made ${way}`);
  if (onProgress) c.onProgress = onProgress;
  await c.execute();
  return way === "wav" ? new Blob([...parts, ...wav], { type: "audio/wav" }) : new Blob([memory.buffer!], { type: "audio/mp4" });
}

export async function toPlayable(b: Blob, seconds: number, onProgress?: (p: number) => void): Promise<Blob> {
  const ways: Way[] = [...(seconds <= SHORT ? ["wav" as const] : []), ...((await canAac()) ? ["aac" as const] : []), ...(seconds > SHORT && seconds <= 3 * SHORT ? ["wav" as const] : []), "opus-mp4"];
  let why: unknown;
  for (const w of ways) try { return await convert(b, w, onProgress); } catch (e) { console.warn(`${w}:`, e); why = e; }
  throw why;
}
