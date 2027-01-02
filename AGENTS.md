# kunkakunka

Voice notes PWA. TanStack Start (React, SPA mode), Better Auth, SQLite or Turso through libSQL, tinyasr in WebAssembly. Why it is like this and what is not tried yet: `docs/decisions.md`.

## Install it for someone

Ask who will use it, and set `MODE` with what they say. Do not choose for them if it is going to a server.

- Only them, on their computer: `pnpm install && pnpm build && pnpm start`, or `docker compose up -d`. No `.env`. This is `local`: no accounts, no limits.
- They and people they choose, on a server: `private`. Everything needs signing in.
- A public website: `demo`, and ask if anyone can make an account (`REGISTRATION=open`) or they accept each person (`closed`).

`docs/install.md` has the steps and what each one needs; `.env.example`, every setting. Never publish a `local` copy: it has no password. Check it with `/api/health`, which also says the mode. With accounts, the first sign-in link is in the log if there is no `SMTP_URL`.

## Map

- `src/engine/`: the transcription, without interface. `speech.ts` is what a speech engine has to give, `models.ts` the list of models, `engines.ts` their code, for the workers; how to add one, `docs/speech-engines.md`. `engine.worker.ts` decodes, resamples, transcribes and compresses in chunks; `jobs.ts`, the queue the screens use. `live.ts` and `live.worker.ts`: the draft while recording (on by default, off in Settings). `assets.ts` keeps the files of the models and reads back what it wrote; `model.ts` has the chosen one and downloads it on demand.
- `src/engine/tinyasr/`: all that is particular to tinyasr, and nothing of it outside. `tinyasr.ts` is the C API and its threads.
- `src/lib/`: the device. `store.ts` (the notes: a TanStack DB collection over IndexedDB), `sync.ts`, `recorder.ts`, `account.ts`, `query.ts`, `keys.ts` (shortcuts), `incoming.ts` (shared files and double click), `install.ts`.
- The ways of using it: `src/server/env.ts` decides (`MODE`, `REGISTRATION`), `src/server/http.ts` protects a copy without accounts (`checkLocal`), `src/lib/mode.ts` and `src/ui/useKind.ts` tell the screens. In `local` everything belongs to a user called `local`. `src/lib/demo.ts`, `src/server/limits.ts`: the limits of the demo. `src/server/access.ts`, `/admin`: who can come in. Access is given by email only; the public form must answer the same to everyone.
- `src/ui/WhoseLink.tsx`, with `unsure` in `account.ts`: a sign-in link that was not asked for in this browser never gets its notes without the person saying so. `src/lib/focus.ts`, `src/ui/Announce.tsx`: keyboard and screen readers.
- `src/lib/thanks.ts`: sharing, and the one time it asks for a star. The address of the project is `repository` in `package.json`, and nowhere else in the code.
- `src/server/` and `src/routes/api/`: the server. Changing `schema.ts` needs `pnpm db:generate`; migrations run at start.
- `src/ui/`, `src/routes/`: the screens. `src/styles.css`: the look, one file. `src/i18n/`: every text, in English, Spanish, Italian and Portuguese (as in Brazil).
- `api/`: the local API (`http.ts`) and the MCP server (`mcp.ts`), for other programs. They run in Node on the computer of whoever asks, apart from the web server, with the engine in a process of its own (`worker.ts`) and ffmpeg to decode. `src/engine/transcriber.ts` is shared with the app. How they are used: `docs/api.md`.
- `contract/`: what the web and Kotlin have in common, once: the tools and messages of the MCP servers, the model, the colours, the shared texts, and examples that both have to pass. `contract/README.md`.
- `kotlin/`: the app for computers and Android without a browser, and its MCP server. It is a project apart, with Gradle: `kotlin/README.md`. The web does not need it.
- `shared/`: used on both sides of the web. `transcript.ts` has words with times and how they survive an edit.
- `serve.mjs`, `serve.config.mjs`: production server, headers and CSP. `src/sw.ts`: service worker.

## TanStack

Use what is already here before writing a helper or adding a library:

- **DB** for the notes (`useLiveQuery`), **Store** atoms for the rest of the state of the device (recorder, jobs, user, language), **Query** for what comes from the server or takes time, **Form**, **Hotkeys**, **Pacer** and **Virtual** (the list of notes).
- **Router**: the search of the list is in the address (`?q=`). **Start**: API routes with the `signedIn` middleware. **AI**: `src/server/correct.ts`.
- No server functions: their addresses change with each build, and an installed app may still be running the previous one.
- The transcript is not virtualised on purpose: it would break the browser's own search, selecting it all and screen readers.
- Their guides are in `node_modules/@tanstack/*/skills`.

## Look

The screen of a recorder: black pixels on yellow by day, yellow on black at night.

- The real wave of each note, drawn in cells of 4 px, is the signature. Red means recording, nothing else.
- Icons: only `pixelarticons` (MIT), at 24 px or a multiple. Departure Mono for the name, page titles and clocks, at multiples of 11 px. The rest, Atkinson Hyperlegible Next.
- Square corners. One `.main` button per place. No cards, shadows or decorative labels.

## Rules

- **The app never sends the audio anywhere to be transcribed**, and the page only talks to its own server. The e2e tests "offline…" and "the page cannot talk to other servers" hold that promise: do not weaken them.
- Never add an endpoint to the web server that transcribes. Other programs use `api/`, on their own computer, and it only opens to others with a token.
- Never hold a whole decoded audio in memory.
- In Safari, sound only starts within the tap: create the `AudioContext` before any `await`. And the installed app has its own storage, with its own model and notes.
- The splash is drawn three times: `src/ui/Splash.tsx`, `public/icon.svg` and `public/startup/` (`node scripts/icons.mjs`).
- The app starts in English, whatever the browser says; people choose another language in the header or in settings. Text on screen goes in `src/i18n/en.ts`, `es.ts`, `it.ts` and `pt.ts`, never in a component. Emails: `src/server/mail.ts`.
- Do not promise what was not measured. `scripts/bench.mjs` measures time and memory.
- The MCP servers of `api/` and `kotlin/` have the same tools, arguments, formats and messages. A tool, an argument or a message is changed in `contract/`, never in only one of them.
- No built-in list of corrections and no vocabulary hints to tinyasr: tested, they do not generalise.
- tinyasr is pinned to a commit with hashes in `contract/asr-assets.json`. To update it, change both, and the commit in `kotlin/engine/Cargo.toml`, and measure again.
- Changing the shape of a note: server `schema.ts`, `shared/api.ts`, and the IndexedDB version in `store.ts`. If it changes the text or the sound, also `Note.kt` and `contract/cases/note.json`.

## Check

`pnpm build && pnpm check && pnpm test && pnpm e2e`. `tests/api.test.ts` needs ffmpeg. The e2e tests use the build, and start one server for each mode (`E2E_PORT` moves them). For Kotlin, `cd kotlin && ./gradlew :core:jvmTest :app:jvmTest :mcp:installDist`, and then `tests/contract.test.ts` compares both MCP servers. With `TEST_DATABASE_URL=http://localhost:8080`, the server tests run against a libSQL server.
