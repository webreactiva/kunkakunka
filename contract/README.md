# What the web and Kotlin have in common

There are two programs: the web app, with its API and MCP server in TypeScript (the root of the project), and the one in Kotlin for computers and Android (`kotlin/`). Whatever both show or answer is here, once. Neither has its own copy: the web imports these files, and Gradle puts them inside the Kotlin build.

| File | What it says | Who reads it |
|---|---|---|
| `mcp.json` | The tools of the MCP server, with their arguments, and every message it can answer | `shared/contract.ts`, `kotlin/mcp` |
| `ffmpeg.json` | How any file becomes sound that the engine understands | `shared/contract.ts`, `kotlin/core` |
| `asr-assets.json` | The files of the speech model, with their hashes, and its languages | `src/engine/tinyasr/`, `scripts/`, `kotlin/core` |
| `look.json` | The colours, by day and at night, the size of a cell and of the pixel font | `kotlin/app`. The web has them in `src/styles.css`, and a test compares them |
| `texts/` | The texts that are the same in both apps, in each language | `src/i18n/`, `kotlin/app` |
| `cases/` | Examples with what has to come out: the text of a transcript, the sound, a note, a conversation with the MCP server | The tests of both |

## To change something

Change it here, and run the tests of both:

```bash
pnpm exec vitest run tests/contract.test.ts
```

```bash
cd kotlin && ./gradlew :core:jvmTest :mcp:installDist
```

With the Kotlin MCP server built, the first one starts the two servers, asks them the same things and compares the answers letter by letter. In CI, `KOTLIN=1` makes it fail if it is not built.

- A new **argument** or message goes in `mcp.json`. Kotlin refuses to start with a key it does not know, so it cannot be forgotten there. Add a question to `cases/mcp.json`.
- A new **tool** also needs its code in `api/mcp.ts` and in `kotlin/mcp`.
- A text that only one of the apps has stays with that app: `src/i18n/` or `kotlin/app/…/Say.kt`.
- The rules that cannot be a file (how words become paragraphs, how a note is written) are code on both sides: `shared/transcript.ts` and `Transcript.kt`. `cases/` keeps them the same.
