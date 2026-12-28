# kunkakunka

Voice notes PWA. TanStack Start (React, SPA mode), Better Auth, SQLite or Turso through libSQL, tinyasr in WebAssembly. What was decided and what is left: `docs/handoff.md` (in Spanish).

## Map

- `src/engine/`: the transcription, without interface. `engine.worker.ts` decodes, resamples, transcribes and compresses in chunks; `tinyasr.ts` is the C API and its threads; `jobs.ts`, the queue the screens use.
- `src/lib/`: the device. `store.ts` (IndexedDB), `sync.ts`, `recorder.ts`, `account.ts`.
- `src/server/` and `src/routes/api/`: the server. Changing `schema.ts` needs `pnpm db:generate`; migrations run at start.
- `src/ui/`, `src/routes/`: the screens. `src/i18n/`: every text, in both languages.
- `shared/`: used on both sides. `transcript.ts` has words with times and how they survive an edit.
- `serve.mjs`, `serve.config.mjs`: production server, headers and CSP. `src/sw.ts`: service worker.

## Rules

- **The audio is never sent anywhere to be transcribed**, and the page only talks to its own server. The e2e tests "offline…" and "the page cannot talk to other servers" hold that promise: do not weaken them.
- Never hold a whole decoded audio in memory.
- Text on screen goes in `src/i18n/en.ts` and `es.ts`, never in a component. Emails: `src/server/mail.ts`.
- Do not promise what was not measured. `scripts/bench.mjs` measures time and memory.
- No built-in list of corrections and no vocabulary hints to tinyasr: tested, they do not generalise.
- tinyasr is pinned to a commit with hashes in `shared/asr-assets.json`. To update it, change both and measure again.
- Changing the shape of a note: server `schema.ts`, `shared/api.ts`, and the IndexedDB version in `store.ts`.

## Check

`pnpm build && pnpm check && pnpm test && pnpm e2e`. The e2e tests use the build. With `TEST_DATABASE_URL=http://localhost:8080`, the server tests run against a libSQL server.
