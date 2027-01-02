# What kunkakunka is made with

kunkakunka is free software under the [GPL-3.0 or later](LICENSE). Copyright (C) 2026 Dani Primo ([webreactiva.com](https://www.webreactiva.com)) and contributors.

It distributes or uses:

| What | Where it is used | Licence |
|---|---|---|
| [tinyasr](https://github.com/dkaraush/tinyasr), with its models | The bundled speech engine, unmodified. The exact commit is in `contract/asr-assets.json`, and its source is in that repository | GPL-3.0-or-later |
| [YODAS v3](https://huggingface.co/datasets/espnet/yodas3) (ESPnet) | The audio those models were mostly trained with | CC BY 3.0 |
| [Whisper tiny](https://github.com/openai/whisper) (OpenAI) | Its encoder is the base of tinylid, which finds the language in tinyasr | MIT |
| [Silero VAD](https://github.com/snakers4/silero-vad) | Finds where there is speech | MIT, Copyright (c) 2020-present Silero Team |
| [Mediabunny](https://mediabunny.dev) | Opens and writes audio files | MPL-2.0 |
| [TanStack](https://tanstack.com), [React](https://react.dev) | The app | MIT |
| [Pixelarticons](https://pixelarticons.com) | Icons | MIT |
| [Departure Mono](https://departuremono.com), [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) | Fonts | OFL-1.1 |
| [Kotlin](https://kotlinlang.org) with its libraries, [Compose Multiplatform](https://www.jetbrains.com/compose-multiplatform/), [AndroidX](https://developer.android.com/jetpack/androidx), [MCP Kotlin SDK](https://github.com/modelcontextprotocol/kotlin-sdk) | Only in `kotlin/` | Apache-2.0 (the SDK, also MIT) |
| [jni](https://github.com/jni-rs/jni-rs) | Joins tinyasr and Kotlin, only in `kotlin/` | MIT or Apache-2.0 |
| "Ask not what your country can do for you", John F. Kennedy, 1961 | The sample recording | Public domain |

The full text of the licences of every package is in `/licenses.txt` of any running copy. `pnpm build` writes it. The app in Kotlin does not have that list yet: make one before you distribute it.

## If you distribute it

Running it for yourself asks nothing of you. If you give copies to others, and a public website gives a copy to each visitor, the GPL asks you to offer the source code of that same version, with your changes. The app already links to it from its About page: set `SOURCE_URL` to your repository when you build.

The name and the logo are not covered by the GPL. For a version with changes of your own, please say it is based on kunkakunka instead of using them as if it were this project.
