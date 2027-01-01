# Use the transcription from other programs

There are two ways, and both run on your computer:

- **An HTTP API**, for scripts, automations and any program that can send a file.
- **An MCP server**, for coding agents and other assistants.

They are apart from the web app: neither its server nor its notes take part. The audio goes from your program to the engine without leaving the computer, unless you open the API to others.

## Why it is not in the web server

There, the server would hear the audio and do the work for everyone. Opening a browser from the server does not avoid it, because that browser would run on the server too. So whoever wants the transcription does the work: you need the project on that computer.

## What you need

[Node](https://nodejs.org) 22.18 or later, [pnpm](https://pnpm.io) and [ffmpeg](https://ffmpeg.org), which reads the audio and video files.

```bash
git clone https://github.com/webreactiva/kunkakunka.git
cd kunkakunka
pnpm install
pnpm assets
```

`pnpm assets` downloads the speech model. There is no need to build the app. The Docker image has only the app, not this.

## The API

```bash
pnpm api
```

And from another terminal:

```bash
curl http://localhost:3737/v1/audio/transcriptions -F file=@interview.mp3
```

It answers `{"text": "…"}`. These are the fields of the form:

| Field | |
|---|---|
| `file` | The audio or video. Compulsory |
| `language` | `en`, `es`, `it` or `pt`. Without it, it is detected |
| `response_format` | `json` (default), `text`, `srt`, or `verbose_json`: duration, language, paragraphs, and words with their times, in seconds |

The address and the fields are those of [OpenAI's transcription API](https://platform.openai.com/docs/api-reference/audio/createTranscription), so a program that lets you change the address of that service may work with `http://localhost:3737/v1`. Other fields, such as `model` or `prompt`, are ignored. `vtt` and `stream` are not there. `language` in the answer is a code, `en`, and not a name.

If something is wrong, it answers `{"error": {"code": "…", "message": "…"}}` with 400 (the request, or an audio that cannot be read), 401, 403, 413 or 500. `GET /health` says if it is up.

Audios are transcribed one at a time, and the rest wait. There is no answer until the end: give your program enough time.

### Settings

They are environment variables.

| | Default | |
|---|---|---|
| `API_PORT` | `3737` | |
| `API_HOST` | `127.0.0.1` | Where it listens. With any other, `API_TOKEN` is compulsory |
| `API_TOKEN` | | If it is there, every request has to bring `Authorization: Bearer <token>` |
| `API_MAX_MB` | `500` | The largest file |

Without a token, it only answers programs of the same computer, and refuses web pages. To open it to others, or to a container:

```bash
API_HOST=0.0.0.0 API_TOKEN=$(openssl rand -hex 32) pnpm api
```

Keep that token, and put HTTPS in front if it leaves your network: without it, the audio and the token travel in the clear. From then on, that computer does the work of whoever has the token.

The file is kept in the temporary folder while it is transcribed, and then deleted.

## The MCP server

It has one tool, `transcribe`, which takes the path of a file (`path`), and if you want its `language` and a `format`: `text`, `timed` (each paragraph with its time) or `srt`.

Your client starts it. Most of them take a configuration like this one, with the path of your copy:

```json
{
  "mcpServers": {
    "kunkakunka": {
      "command": "node",
      "args": ["/path/to/kunkakunka/api/mcp.ts"]
    }
  }
}
```

Use `node`, not `pnpm`, which writes lines of its own where the protocol goes.

The audio stays on your computer, but **the text goes to your assistant**, and to its provider if the model is not local. The tool can read any audio or video your user can read: that is for your client to ask about.

If a long recording fails because of the time, raise the limit for tools in your client. The server reports its progress, and some clients wait longer because of it.

## What to expect

The same draft as in the app: see [the README](../README.md#what-to-expect). On a 4-core container, without GPU, 308 s of speech (an 11 s sample repeated 28 times) took 13 to 15 s and 440 MB at most, besides the 80 MB of the API. A minute after the last one, the engine closes and gives its memory back.
