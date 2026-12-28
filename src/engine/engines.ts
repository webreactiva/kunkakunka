// The code of each engine, loaded when it is needed. Only for the workers: this way it stays out of the page.
import type { SpeechModel, StartEngine } from "./speech.ts";

export const ENGINES: Record<string, () => Promise<StartEngine>> = {
  tinyasr: async () => (await import("./tinyasr/engine.ts")).start,
};
export const engineOf = (m: SpeechModel): Promise<StartEngine> => (globalThis.speechForTests?.engines[m.engine] ?? ENGINES[m.engine])();
