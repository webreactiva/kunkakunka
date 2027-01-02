# Speech engines

The app comes with one speech model, [tinyasr](https://github.com/dkaraush/tinyasr). You can add others, or put yours in its place: a different engine, or one model for each language. Whatever you add has to follow two rules of the product:

- It runs in the browser. The audio is never sent anywhere to be transcribed.
- Its files are downloaded from the server of the app, not from a CDN or a model hub.

With one model in the list, the app looks as it does now. With more, Settings shows a menu, the choice stays in that browser, and each model keeps its own download.

## The pieces

| File | What it has |
|---|---|
| `src/engine/speech.ts` | The interface: `SpeechModel`, the light description for the screens, and `Engine`, the code that runs in a worker |
| `src/engine/models.ts` | The list of models. The first is the default |
| `src/engine/engines.ts` | How to load the code of each engine. Several models can share one |
| `contract/asr-assets.json` | The files of tinyasr, with their size and hash |
| `src/engine/tinyasr/` | All that is particular to tinyasr. Use it as the example |

The app does the rest: it decodes the file, mixes it to mono, resamples it to 16 kHz, downloads and checks the model, turns words into paragraphs and compresses the audio.

## Add one

1. **List its files** in a JSON file, such as `shared/whisper-assets.json`. `from` is the address of each file, relative to `source`. Point to a fixed commit, not to a branch: the build stops if a hash does not match.

   ```json
   {
     "version": "whisper-tiny-1",
     "source": "https://example.com/models/COMMIT/",
     "files": {
       "encoder.onnx": { "from": "onnx/encoder.onnx", "bytes": 123, "sha256": "…" }
     }
   }
   ```

   `version` names the folder (`/asr/<version>/`) and the cache. Browsers keep those files for a year, so change it whenever a file changes, and do not use the one of another model.

2. **Describe it** in `src/engine/whisper/model.ts`, with an object of type `SpeechModel`. `needs(threads)` gives the files for that many threads. If one thread needs different files, they are downloaded as well: threads can fail one day without a connection. This file is also read by Node, so import the JSON `with { type: "json" }`, and nothing that needs a browser.

3. **Write the engine** in `src/engine/whisper/engine.ts`: a `start` function of type `StartEngine`. It gets the files, already checked, and returns an `Engine`:

   - `transcribe(lang)` gives an object with `push(pcm)` and `finish()`. Both return the words that are ready, or a promise of them, and an empty list if there are none yet. The next piece of audio waits for that promise.
   - `detect(pcm)` tells the language. It hears up to the first minute. Without it, set `detects: false`: people choose the language. Until they do, it is the language of the app, if the model has it, or the first of the model.
   - `listen(lang)` writes while someone speaks. Without it, set `live: false`: there is no live text, and Settings says so.

4. **Add it** to `models.ts` and to `engines.ts`, one line in each.

5. Run `pnpm assets`, which downloads the files of every model in the list into `public/asr`, and then the checks in `AGENTS.md`.

For one model per language, add several `SpeechModel` with the same `engine`, each with its own `id`, `langs` and `version`. `start` gets the model it has to open as its third argument.

If you remove tinyasr, or change the default, correct the text too: "What to expect" in `src/i18n/` has figures measured with tinyasr, and the README names it.

## What to take care of

- **Memory.** Do not keep the whole audio: an hour at 16 kHz is 230 MB. Keep what your window needs and let go of the rest. Do not keep `files` either: a function you return holds on to everything that any function beside it uses.
- **Words.** `RawWord` is a word with its start and end, in seconds from the beginning of the audio, not of the window. A word with blank text ends the paragraph. `join` sticks it to the one before.
- **An engine that gives no times for the words.** Give the ones of the sentence, shared among its words: `spreadText(text, start, end)` in `shared/transcript.ts` does it. Pressing a word will play from near it, not from it.
- **Threads.** `start` is called with up to 4. If it fails, it is called again with 1.
- **Node.** The API and the MCP server ([`docs/api.md`](api.md)) run the first model of the list in Node, which has no page and only a small stand-in for `Worker` (`api/worker.ts`). If your engine needs more than that, they will not work with it. With `detects: false`, they use its first language when nobody gives one.
- **Errors.** Throw. The app shows a message and keeps the audio.

## A sketch for Whisper

**Not tested.** It shows the shape of an engine with fixed windows; `openWhisper` is the part you have to write or bring, for example over onnxruntime-web.

```ts
import { spreadText, type RawWord } from "../../../shared/transcript.ts";
import type { StartEngine } from "../speech.ts";

const RATE = 16000, WINDOW = 30 * RATE;

export const start: StartEngine = async (files, threads) => {
  const whisper = await openWhisper(files, threads);
  return {
    transcribe(lang) {
      const buf = new Float32Array(WINDOW);
      let held = 0, from = 0;
      const run = async () => {
        const words: RawWord[] = [];
        // One segment: { text, start, end }, in seconds from the start of the window
        for (const s of await whisper.run(buf.subarray(0, held), lang)) words.push(...spreadText(s.text, from + s.start, from + s.end));
        from += held / RATE;
        held = 0;
        return words;
      };
      return {
        async push(pcm) {
          const out: RawWord[] = [];
          for (let at = 0; at < pcm.length;) {
            const n = Math.min(WINDOW - held, pcm.length - at);
            buf.set(pcm.subarray(at, at + n), held);
            held += n; at += n;
            if (held === WINDOW) out.push(...(await run()));
          }
          return out;
        },
        finish: async () => (held ? run() : []),
      };
    },
  };
};
```

This cuts words that fall between two windows. A better one moves the window to the end of the last whole segment.

`e2e/fake-engine.js` is a small engine of this kind that does work. It is the one the tests use to check that the app does not depend on tinyasr.

## Security headers

They are in `serve.config.mjs`, and an engine has to live with them:

- `connect-src 'self'` keeps the promise about the audio. Do not open it. Many libraries download the model, or their own WebAssembly, from another server unless told otherwise: put those files in the JSON and give the library their bytes.
- `script-src` allows WebAssembly (`'wasm-unsafe-eval'`) but not `eval`, and `worker-src 'self'` does not allow workers made from a `blob:`.
- COOP and COEP (`require-corp`) are what allow threads. Files from the app's own server need nothing else.

Put the WebAssembly in the JSON, not in an `import`. What is imported goes into the app shell, which everyone downloads on their first visit, whether they use that model or not.

## Measure it

```bash
pnpm build
node scripts/bench.mjs AUDIO --model whisper --lang en --threads 4 --out text.txt
node scripts/bench.mjs AUDIO --threads 1
```

It runs the real build in Chromium and prints the time and the peak memory. The memory is that of the largest Chromium page on the computer, so close the others. `--set name=number` sends a number to `transcribe` as `tuning`; tinyasr takes `beam`. Compare the text with one you trust, and try a phone too: `/diagnostics` runs the chosen model on the device in your hand.

## Licences

The app is GPL-3.0-or-later, and it stays so without tinyasr. tinyasr is GPL-3.0-or-later too, so a build that includes it is GPL for both reasons: if you distribute it, publish its source. Check that the licences of your engine and of its model let you distribute them together with the app. The licence of a model is often not the one of its code. What you write in `licence` and `credits` appears in About.
