<p align="center">
  <img src="docs/images/banner.png" alt="kunkakunka" width="640">
</p>

<p align="center"><strong>Voice notes, transcribed on your own device.</strong><br><a href="README.es.md">En español</a> · <a href="docs/install.md">Install it</a></p>

Record a note, or open an audio or video file. The text is made inside your browser: **no server hears your audio to transcribe it.** Correct it while you listen to each word, and find it again later.

> **What does the name mean?** In Quechua, *kunka* is the neck, the throat and also the voice. Quechua can repeat a noun to name many of them together: *rumi* is a stone, and *rumi-rumi*, stony ground. *Kunkakunka* is not a word we have found in a dictionary, but read that way it would be a gathering of voices.



https://github.com/user-attachments/assets/36851e91-a663-49f9-a301-86307779d353



<p align="center">
  <img src="docs/images/screens.png" alt="Three screens of the app on a phone: the list of notes, a recording with its text appearing, and a note with its player" width="820">
</p>

- The text appears while you speak. When you finish, the recording is transcribed again with more care.
- It works offline, and is installed like an app on phones and computers.
- Press a word to hear it. Export to .txt or .srt.
- It understands English, Spanish, Italian and Portuguese. The app itself is in the same four.
- The speech engine is [tinyasr](https://github.com/dkaraush/tinyasr), a 40 MB download. [Others can be plugged in](docs/speech-engines.md).
- Other programs and coding agents can use the transcription, on your computer, through [an API and an MCP server](docs/api.md).
- There is also [an app without a browser](#without-a-browser), for computers and Android.
- If you want, an AI looks for misheard words in the text of a note. It is off until you set it up, and you review each change.
- No analytics, and the page only talks to its own server.

## Install it

You need [Node](https://nodejs.org) 22.18 or later and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/webreactiva/kunkakunka.git
cd kunkakunka
pnpm install
pnpm build
pnpm start
```

Open <http://localhost:3000>. There are no accounts, no limits and nothing to configure. With Docker: `docker compose up -d`.

It can also live on a server. One setting, `MODE`, says for whom:

| `MODE` | For |
|---|---|
| `local` | You, on your computer or in your home network. No accounts, no limits. It is the default |
| `private` | You and the people you let in. Nothing works without signing in; after that, no limits |
| `demo` | A public website. Anyone can try it with limits, and there are accounts, open to all or only to those you accept |

[`docs/install.md`](docs/install.md) explains each one, HTTPS, copies and updates. If you use a coding agent, ask it to install the project: [`AGENTS.md`](AGENTS.md) tells it how.

## Without a browser

There is a first version of an app for computers and Android, in Kotlin. It records, opens audio and video files and transcribes them, and the notes stay on the device: it has no accounts, and on Android it does not even have permission to use the network.

<p align="center">
  <img src="docs/images/desktop.png" alt="The app on a computer, by day: the list of notes on the left, and on the right a note with its player and its text" width="820">
</p>

<p align="center">
  <img src="docs/images/desktop-recording.png" alt="The same window at night, while recording: the clock, the wave and the keys to discard, pause and finish" width="820">
</p>

With JDK 21, [Rust](https://rustup.rs) and [ffmpeg](https://ffmpeg.org), this opens it:

```bash
cd kotlin && ./gradlew :app:run
```

On a computer, the folder at the top lets you choose where to also leave each note as an mp3 and a text file. If it is a folder that Google Drive or another service syncs, the notes go there without giving the app any account.

There are no installers to download yet. It does less than the web: no text while you speak, no editing, no search and no syncing. It has only been run on Linux: nobody has tried it yet on a Mac, on Windows or on a phone. [`kotlin/README.md`](kotlin/README.md) has the rest, and how to build it for Android.

## What to expect

You get a draft. Measured on a 4-core server CPU without GPU, in headless Chromium:

| Audio | Time | Peak memory of the tab | Different words | Stored audio |
|---|---|---|---|---|
| 74 min, two voices, Spanish, 88 MB mp3 | 243 s | 441 MB | 11.4 % | 14.7 MB |

The reference is another automatic transcript, so it is good for comparing, not as a real error rate. In earlier tests, one clear voice gave about 5 %.

- It misspells names and technical terms, and not always the same way.
- With several people it skips short sentences. It does not say who is speaking.
- It has been used on an iPhone, where the sound of the player failed. That has been changed since, and is not confirmed on one yet. We have not measured its speed on phones, nor tried Firefox. Settings > Test this device does it on yours.

## Where your things are

- In the web app, the notes are in your browser, and on the server you or someone else has installed: the text and a compressed copy of the audio. They are not end-to-end encrypted, so whoever runs the server can read them.
- In a demo without an account, they stay in the browser. To count the transcriptions, the server keeps a code made from the IP address, not the address, until the next day.
- In the app without a browser, they are only on that device, and nobody makes a copy for you, unless you choose a folder for the copies. If a service syncs that folder, it has your audio and your text.
- AI correction sends the text of one note, never the audio, and only when you ask.

## Contribute

[`CONTRIBUTING.md`](CONTRIBUTING.md) says how, [`AGENTS.md`](AGENTS.md) where everything is and [`docs/decisions.md`](docs/decisions.md) why it is like this. If it is useful to you, a star helps others find it.

## Licence

[GPL-3.0 or later](LICENSE), like tinyasr and its models. If you give copies to others, or publish it on a website, offer them the source code of your version. What it is made with is in [`THIRD_PARTY.md`](THIRD_PARTY.md).

Made with love by Dani Primo, from [webreactiva.com](https://www.webreactiva.com).
