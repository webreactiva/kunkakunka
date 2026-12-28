// Takes the samples of the microphone, a fifth of a second at a time, to the transcription.
declare const sampleRate: number;
declare function registerProcessor(name: string, p: unknown): void;
declare class AudioWorkletProcessor { port: MessagePort }

const SIZE = Math.round(sampleRate / 5);
registerProcessor("mic", class extends AudioWorkletProcessor {
  #buf = new Float32Array(SIZE); #at = 0;
  process([input]: Float32Array[][]) {
    const ch = input[0];
    if (ch) for (const v of ch) {
      this.#buf[this.#at++] = v;
      if (this.#at === SIZE) { this.port.postMessage(this.#buf, [this.#buf.buffer]); this.#buf = new Float32Array(SIZE); this.#at = 0; }
    }
    return true;
  }
});
export {};
