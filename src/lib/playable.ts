// Some Safari versions do not play Opus inside WebM. The same sound inside an MP4, without encoding it again, they do.
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } from "mediabunny";

export async function toMp4(b: Blob): Promise<Blob> {
  const target = new BufferTarget(), input = new Input({ source: new BlobSource(b), formats: ALL_FORMATS });
  const c = await Conversion.init({ input, output: new Output({ format: new Mp4OutputFormat(), target }), showWarnings: false });
  if (!c.isValid) throw new Error("this audio does not fit in an mp4");
  await c.execute();
  return new Blob([target.buffer!], { type: "audio/mp4" });
}
