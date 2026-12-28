import manifest from "../../../shared/asr-assets.json" with { type: "json" };
import type { SpeechModel } from "../speech.ts";
import { hasRelaxedSimd } from "../threads.ts";

export const MODEL = "en-es-it-pt.tzf.gz", VAD = "silero_vad.onnx.gz", PARA = "tinypar.tpar.gz", LID = "tinylid.bin.gz";
export const wasmName = (threads: number) => `tinyasr${threads > 1 ? "-mt" : ""}${hasRelaxedSimd() ? "-relaxed" : ""}.wasm`;

export const tinyasr: SpeechModel = {
  id: "tinyasr", engine: "tinyasr", name: "tinyasr", homepage: "https://github.com/dkaraush/tinyasr", licence: "GPL-3.0-or-later",
  credits: [
    ["YODAS v3", "https://huggingface.co/datasets/espnet/yodas3", "CC BY 3.0"],
    ["Silero VAD", "https://github.com/snakers4/silero-vad", "MIT"],
  ],
  langs: ["en", "es", "it", "pt"], detects: true, live: true, manifest,
  needs: (threads) => [wasmName(threads), MODEL, VAD, PARA, LID],
};
