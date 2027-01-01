# Contribute

Thank you. Bugs, ideas and code are welcome, in English or Spanish.

**A bug:** open an issue with what you did, what happened and what you expected. If it has to do with recording, sound or speed, add the report of Settings > Test this device. It has no personal data, but read it before pasting it. Do not attach recordings of other people.

**A phone or browser you have tried:** that report is useful even if everything went well. We cannot try them all.

**Code:**

```bash
pnpm install
pnpm dev
```

It opens on <http://localhost:3000>. Before sending it:

```bash
pnpm build && pnpm check && pnpm test && pnpm e2e
```

`pnpm test` needs [ffmpeg](https://ffmpeg.org), for the API. The first time, `pnpm e2e` needs its browser: `pnpm exec playwright install chromium`.

[`AGENTS.md`](AGENTS.md) is the map of the code and its rules, for people and for coding agents. The ones that are not negotiable: the app never sends the audio anywhere to be transcribed, the page only talks to its own server, and there are no analytics.

- **Another language for the app:** one file in `src/i18n/` and a line in `index.ts`.
- **Another speech engine or model:** [`docs/speech-engines.md`](docs/speech-engines.md).
- **A big change:** open an issue first, so nobody works for nothing.

Your contributions are published under the GPL-3.0 or later, like the rest.
