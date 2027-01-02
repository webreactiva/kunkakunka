# kunkakunka in Kotlin

The app for computers and Android, and an MCP server that needs no Node. Without a browser inside: the screens are drawn by Compose, and the speech engine is tinyasr compiled for each system. What it shares with the web is in [`contract/`](../contract/README.md).

It records, opens audio and video files, transcribes them, and keeps the notes on the device, to hear, copy, rename or delete. It has no accounts and uses no network.

<p align="center">
  <img src="../docs/images/desktop.png" alt="The app on a computer, by day: the list of notes on the left, and on the right a note with its player and its text" width="820">
</p>

<p align="center">
  <img src="../docs/images/desktop-recording.png" alt="The same window at night, while recording: the clock, the wave and the keys to discard, pause and finish" width="820">
</p>

**It does not have yet**, and the web does: the text while you speak, notes on several devices, correcting the text word by word, searching, exporting, the AI and the HTTP API. There is no version for iPhone.

On Android, recording goes on with the screen locked, but transcribing and playing do not: the app keeps the screen on while it does them, and if you lock it or go to another app, the system can stop them. A transcription that is cut can be asked for again.

## What you need

JDK 21, [Rust](https://rustup.rs) and, on a computer, [ffmpeg](https://ffmpeg.org) to open files that are not ours and to make the mp3 of the copies. For Android, also its SDK with the NDK, in `ANDROID_HOME`, and its targets in Rust:

```bash
rustup target add aarch64-linux-android x86_64-linux-android
```

The first build downloads the speech model and checks it against the hashes of the contract.

| | |
|---|---|
| `./gradlew :app:run` | Opens the app |
| `./gradlew :app:packageDistributionForCurrentOS` | Makes its installer |
| `./gradlew :android:assembleDebug` | The APK, in `android/build/outputs/apk/debug` |
| `./gradlew :mcp:installDist` | The MCP server, in `mcp/build/install/kunkakunka-mcp` |
| `./gradlew :core:jvmTest :app:jvmTest` | The tests. They leave a picture of every screen in `app/build/shots` |

On a computer the notes are in the folder for data of each system, and `KUNKAKUNKA_DIR` moves them. Each one is two files: `.wav`, and `.json` with its text.

## Copies in a folder

On a computer, the key with a folder chooses where to leave a copy of every note: `2027-01-02 09.09 Title.mp3` and `.txt`. It can be a folder that Google Drive, or another service, syncs: the app only writes files, and knows nothing of accounts.

- It goes in one direction. What is changed there does not come back, and deleting a note leaves its copy.
- A new title changes the name of the files. A text that someone corrected there is not written over: the new one goes beside it, with `(2)`.
- If the folder is not there, it says so and tries again each minute. It does not make it: it may be a disk that is not connected.
- Without ffmpeg, the audio is a `.wav`.
- Do not point `KUNKAKUNKA_DIR` at a synced folder: it has recordings that are not finished.

## Map

- `engine/`: tinyasr for the JVM and Android, in Rust. Nothing else is in Rust.
- `core/`: without screens. `commonMain` has the contract, the transcript, the sound and the note; `Engine` is what a speech engine has to give. `sharedJvm` is what computers and Android have in common.
- `mcp/`: the MCP server.
- `app/`: the app. `Store.kt` is what it does, `App.kt` the screens, `Look.kt` the pieces, `Say.kt` the texts of its own. `Device.kt` is all that changes from one system to another: `Desktop.kt` and `Android.kt` are the two there are. `FolderCopies.kt`, only on computers, makes the copies in a folder.
- `android/`: the package for Android: manifest and icon.

## Rules

- **Android does not get the `INTERNET` permission.** The system itself keeps the audio from leaving. The model goes inside the app.
- Nothing from `java.*` or `android.*` in `commonMain`: it would close the door to an iPhone.
- Only `foundation` from Compose, without Material: the look is ours.
- Never hold a whole audio in memory: it is written and read in pieces.
