# kunkakunka

Voice notes, transcribed on your own device. [En español](README.es.md).

Record a note or open an audio or video file. The text is made inside the browser with [tinyasr](https://github.com/dkaraush/tinyasr): no server hears your audio to transcribe it. Correct it while you listen to each word. Without an account it is a demo: 3 transcriptions a day, up to 15 minutes each. With an account, which you ask for while it is a closed beta, there are no such limits and your notes follow you to your other devices.

While you record, a draft of the text appears as you speak, once the speech model is on the device; it can be turned off in Settings. When you finish, the recording is transcribed again with more context.

It is an installable PWA, works offline, and is in English, with Spanish as an option. Installed, it receives audio shared from other Android apps and opens audio files on a computer. In Safari the installed app has storage of its own: download the model there again, from Settings. It transcribes English, Spanish, Italian and Portuguese.

## What to expect

You get a draft. Measured on a 4-core server CPU without GPU, in headless Chromium, with 4 threads:

| Audio | Time | Peak memory of the tab | Different words (WER) | Stored audio |
|---|---|---|---|---|
| 74 min, two voices, Spanish, 88 MB mp3 | 243 s | 441 MB | 11.4 % | 14.7 MB |

The reference is another automatic transcript, so the WER is good for comparing, not as a real error rate. In earlier tests, one clear voice gave about 5 %.

- It misspells names and technical terms, and not always the same way.
- With several people it skips short sentences. It does not say who is speaking.
- The text while recording was about one or two seconds behind the voice on that same server. A device that cannot keep up stops it, and the recording goes on.
- **Not tested yet by us on real phones, Safari or Firefox.** Open `/diagnostics` on your device: it checks what the browser supports and measures the speed.

## Where your things are

- Without an account, your notes stay in the browser. To count the demo, the server keeps a code made from the IP address, not the address, until it counts the next day.
- With an account, the text and a compressed copy of the audio (Opus, about 11 MB an hour) are stored in the server's database. They are not end-to-end encrypted: whoever runs the server can read them.
- AI correction is optional. It sends the text of one note, never the audio, and only when you ask. You review each change.
- No analytics. A content security policy keeps the page from talking to any other server.

## Run it

You need Node 22.18 or later and pnpm.

```bash
pnpm install
pnpm dev
```

It opens on <http://localhost:3000>. The first time it downloads tinyasr's model (42 MB) and checks its hash. Without a mail server, sign-in links appear in the terminal.

With Docker:

```bash
docker build --build-arg SOURCE_COMMIT=$(git rev-parse HEAD) -t kunkakunka .
```

```bash
docker run -p 3000:3000 -v kunkakunka:/data --env-file .env kunkakunka
```

Outside localhost it needs HTTPS: browsers only give the microphone and threads to secure pages. Behind a proxy, let it pass the `Cross-Origin-*` headers.

### Settings

Copy `.env.example` to `.env`. The ones that matter:

| Variable | What it is |
|---|---|
| `BASE_URL` | The public address. The links in the emails use it |
| `BETTER_AUTH_SECRET` | Required in production: `openssl rand -base64 32` |
| `DATABASE_URL` | `file:./data/kunkakunka.db`, or `libsql://…` to use Turso, with `DATABASE_AUTH_TOKEN`. The audio is in the database too, so nothing else changes. Changing the address does not move existing data |
| `SMTP_URL`, `MAIL_FROM` | To email the sign-in links |
| `ADMIN_EMAILS` | Who lets people in, at `/admin`. **Without it nobody can come in**, unless they are in `ALLOWED_EMAILS` |
| `ALLOWED_EMAILS` | Who can always sign in, without asking |
| `DEMO_PER_DAY`, `DEMO_MINUTES` | Limits without an account: 3 transcriptions a day per IP address, 15 minutes each. 0 is no limit. They are counted, not enforced: the transcription runs in the visitor's browser |
| `CLIENT_IP_HEADER` | Only with two proxies, for example `cf-connecting-ip` with Cloudflare |
| `AI_API_KEY`, `AI_MODEL` | Turns on AI correction. OpenRouter and GPT Luna by default; any OpenAI-compatible API works |

### Come in for the first time

Put your address in `ADMIN_EMAILS`, open `/signin` and write it. The link arrives by email, or in the server log if there is no `SMTP_URL`. Then, in Settings, "Manage access" shows who has asked and lets you invite others.

## Contribute

```bash
pnpm build && pnpm check && pnpm test && pnpm e2e
```

[`AGENTS.md`](AGENTS.md) says where everything is. A new interface language is one file in `src/i18n/`.

## Licence

GPL-3.0 or later, as tinyasr and its models are. If you distribute it, or a version of it, publish its source. The page links to the exact commit it is running (`SOURCE_URL`, `SOURCE_COMMIT`).

It includes or uses: [tinyasr](https://github.com/dkaraush/tinyasr) (GPL-3.0-or-later), trained mostly on [YODAS v3](https://huggingface.co/datasets/espnet/yodas3) (CC BY 3.0); [Silero VAD](https://github.com/snakers4/silero-vad) (MIT); [Mediabunny](https://mediabunny.dev) (MPL-2.0); the [TanStack](https://tanstack.com) libraries and [Pixelarticons](https://pixelarticons.com) (MIT); Atkinson Hyperlegible Next and [Departure Mono](https://departuremono.com) (OFL-1.1). The sample is a public domain recording of John F. Kennedy.
