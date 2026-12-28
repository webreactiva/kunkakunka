// The speech models people can choose from. The first is the default; with only one, there is nothing to choose.
// scripts/fetch-asr.mjs reads this file too, with node: nothing here may need a browser to load.
import type { SpeechModel, StartEngine } from "./speech.ts";
import { tinyasr } from "./tinyasr/model.ts";

const MODELS: readonly SpeechModel[] = [tinyasr];

declare global {
  /** Only the tests set it, before the app loads (e2e/fake-engine.js). */
  var speechForTests: { models: SpeechModel[]; engines: Record<string, () => Promise<StartEngine>> } | undefined;
}
export const models = (): readonly SpeechModel[] => [...MODELS, ...(globalThis.speechForTests?.models ?? [])];
export const modelOf = (id: string | null): SpeechModel => models().find((m) => m.id === id) ?? models()[0];
