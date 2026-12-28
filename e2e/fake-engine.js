// A second speech engine, only for the tests: it writes how much it has heard. It works as Whisper would: windows of a
// fixed length, answers that take a while, no detection of the language and no live text.
// It runs in the page and, put before its code, in the worker (see speechForTests in src/engine/models.ts).
{
  const RATE = 16000, WINDOW = 4 * RATE;
  const start = async (files, threads, model) => {
    const word = new TextDecoder().decode(files.get("word.bin"));
    return {
      transcribe(lang) {
        const buf = new Float32Array(WINDOW);
        let held = 0, from = 0;
        const run = async () => {
          await new Promise((ok) => setTimeout(ok, 20));
          const words = [word, lang, `${(held / RATE).toFixed(1)}`, "\n\n"].map((text) => ({ text, start: from, end: from + held / RATE }));
          from += held / RATE; held = 0;
          return words;
        };
        return {
          async push(pcm) {
            const out = [];
            for (let at = 0; at < pcm.length;) {
              const n = Math.min(WINDOW - held, pcm.length - at);
              buf.set(pcm.subarray(at, at + n), held); held += n; at += n;
              if (held === WINDOW) out.push(...(await run()));
            }
            return out;
          },
          finish: async () => (held ? run() : []),
        };
      },
    };
  };
  globalThis.speechForTests = {
    models: [{
      id: "fake", engine: "fake", name: "Fake", homepage: "https://example.com/fake", licence: "MIT", langs: ["fr", "es"], detects: false, live: false,
      manifest: { version: "fake-1", source: "https://example.com/", files: { "word.bin": { from: "word.bin", bytes: 5, sha256: "0040953a08da7b8f09eb30b49911420a07db773387a292f290c494b76ec21ecc" } } },
      needs: () => ["word.bin"],
    }],
    engines: { fake: async () => start },
  };
}
