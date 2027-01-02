# Why it is like this

What was decided, what was measured and what is still open.

## Decisions

- **In the app, the transcription runs in the browser, always.** It is the point of the project. A content security policy and two tests keep the promise.
- **Other programs transcribe on their own computer too** (`api/`). The web server cannot do it without hearing the audio and paying for it, not even with a headless browser, which would run there as well. The engine is WebAssembly and does not need a browser: in Node, 308 s of speech (an 11 s sample repeated) took 13 to 18 s with 4 threads on a 4-core container. The only way for an audio to leave its computer is that the owner of a copy opens the API to others, with a token, and they send it.
- **The notes are first on the device** (IndexedDB) and then on the server. Everything works offline and is saved when the connection comes back.
- **If a note changes on two devices, nothing is lost:** the one on the server stays, and the other is kept as a copy.
- **The audio is inside the database**, in pieces of 512 kB. There is one database to copy, and Turso works without another store. With many users, an object store would be cheaper.
- **Three ways of using it** (`MODE`), and the safe one if nobody chooses: a copy with a public address and no `MODE` asks everyone to sign in.
- **Without accounts there is still a user**, called `local`. The rest of the code does not know the difference.
- **There are no passwords.** A link by email, which can also be pasted: on an iPhone, an installed app does not share its session with Safari, where the link opens.
- **The form for asking to come in answers the same to everyone**, so nobody can find out who has an account.
- **The limit of the demo is a soft one.** The server only counts, with a code made from the IP address that changes each day. People behind the same address share it. Offline, the device counts.
- **The text while recording is a draft.** When the recording ends, it is transcribed again with more context. If the device is 15 s behind, the text stops and the recording goes on.
- **The AI returns loose changes**, not the whole text: it is cheaper, each one is reviewed, and the words keep their times.
- **The shortcuts always have a modifier key**, so they do not clash with screen readers or voice control.
- **TanStack DB is a release candidate** (1.0.0-rc). It is only in `src/lib/store.ts`.
- **A link that nobody asked for in this browser asks who you are** before giving the notes of the browser to that account. Someone could send you theirs.
- **The AI has a limit of tokens a day for each person** (`AI_DAILY_TOKENS`). They are counted before sending, and corrected with what the service says it spent. The answer of the last request can go a little over.
- **If the server goes back to an older copy**, the devices notice because their version is ahead, and send again what they have. If others have already made enough changes, they cannot notice.
- **The app in Kotlin is beside the web, not in its place.** The web works anywhere without installing anything. Outside the browser the same engine is faster, and Android lets it record with the screen locked. There is no webview: it would be the web again, with its speed.
- **What both have in common is data, not code** (`contract/`). Compiling Kotlin for the web would have changed an app that works. Two MCP servers that read the same file cannot have different tools, and a test asks both the same things.
- **The app in Kotlin copies to a folder, and does not work in it.** With the notes themselves inside Google Drive, it would upload recordings that are not finished, and two computers would write over each other. Copies go in one direction, with names that people understand, and need no account nor permission.
- **The app in Kotlin has no accounts yet**, and on Android it cannot use the network. Syncing will need to decide again about that permission.
- **No analytics.**

## Measured

A container with 4 cores and no GPU, headless Chromium, tinyasr `39021c5`.

| Test | Result |
|---|---|
| 74 min, 4 threads, `beam` 4, transcribing and compressing | 243 s, peak of 441 MB, 11.4 % of different words |
| The first 5 minutes: 4 threads with `beam` 4 / `beam` 1 / one thread with `beam` 4 | 15.7 / 15.1 / 32.1 s |
| Opening a note of 10,564 words | 0.3 s |
| AI on 2,605 words (`~openai/gpt-luna-latest`) | 16 s, 41 valid changes. How much it improves the text was not measured |
| 308 s of speech (an 11 s sample repeated), only the engine: WebAssembly in Node / native, 4 threads | 16.9 / 5.8 s, the same text. With echo or noise, some words change |
| The same, one thread | 39.6 / 8.4 s |

The reference of the 74 minutes is another automatic transcript.

## Not tried yet

- **Speed and memory on real phones.** The live text has been seen working on an iPhone. Nobody has measured a one-hour recording there: in Chromium on a server, one that was cut and recovered got to the end, text and audio. `/diagnostics` makes the report.
- Firefox, sharing from Android and opening files from a computer with the installed app.
- Going through the whole app with a screen reader.
- Many users on one server.
- **The app in Kotlin on a real device.** It has been built for Android and not run there: its service for recording, the files that other apps share, and how much memory it needs are only checked against the documentation and the code of Android. On a computer, its tests and the packaged app ran on Linux, with a made-up microphone and no speakers. Nobody has tried macOS or Windows.

**Audio in Safari.** On an iPhone the transcription was right and the player was silent. Two causes are likely, and there may be more:

- While recording, the sound goes to the earpiece and obeys the silent switch. `soundFor` in `src/lib/session.ts` says what comes next, recording or playing.
- Safari can fail with Opus in WebM that comes from the page itself, sometimes without an error ([WebKit bug 245428](https://bugs.webkit.org/show_bug.cgi?id=245428)). That was the format of every note. So in Safari nothing waits for an error: it records in MP4, and any note in another format gets a copy before it is played (`src/lib/playable.ts`), WAV if it is short and AAC if it is long.

This was tested in Chromium pretending to be Safari and in WebKitGTK, not on an iPhone. `/diagnostics` has a sound test, because a browser does not know that it is mute.
