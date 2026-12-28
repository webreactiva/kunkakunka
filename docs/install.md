# Install kunkakunka

First decide who will use it. `MODE`, in `.env`, says so.

| | `local` | `private` | `demo` |
|---|---|---|---|
| For | You, on your computer or in your home network | You and the people you let in, on a server | Anyone who visits, on a public website |
| Signing in | There is no such thing | Needed for everything | Only to go past the limits |
| Limits | None | None | Without an account: 3 transcriptions a day, up to 15 minutes each |
| Who gets an account | – | Whoever you invite | With `REGISTRATION=closed`, whoever asks and you accept. With `REGISTRATION=open`, anyone |
| Needs | Nothing | HTTPS, a secret, an administrator and better a mail server | The same as `private` |

Without `MODE`, it is `local` if `BASE_URL` is localhost or is not set, and `private` if it is any other address. So a copy that is published without thinking about it is closed, not open.

In every mode the transcription happens in the browser. The server only serves the app and the speech model, and keeps the notes.

## For yourself: `local`

You need [Node](https://nodejs.org) 22.18 or later and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/delineas/kunkakunka.git
cd kunkakunka
pnpm install
pnpm build
pnpm start
```

Open <http://localhost:3000>. There is nothing to configure. The build downloads the speech model (about 42 MB) and checks it. Your notes are in `data/kunkakunka.db`.

With Docker instead:

```bash
docker compose up -d
```

**Without accounts, whoever can open it can read your notes.** That is why it only listens to your own computer, and refuses requests from public addresses, from other websites and for names that are not its own.

To use it from your phone at home:

1. Browsers only give the microphone to pages with HTTPS, so `http://192.168.1.10:3000` is not enough. The simplest way is a private network with certificates, such as [Tailscale](https://tailscale.com/kb/1312/serve) (`tailscale serve 3000`), or a proxy like Caddy in your network.
2. Set `MODE=local` and `BASE_URL` to that address.

Do not put a `local` copy behind an address that anyone can open. For that there is `private`.

## For you and the people you let in: `private`

On a server with a domain and HTTPS:

```ini
MODE=private
BASE_URL=https://notes.example.com
# openssl rand -base64 32
BETTER_AUTH_SECRET=
ADMIN_EMAILS=you@example.com
SMTP_URL=smtps://user:password@smtp.example.com
MAIL_FROM=kunkakunka <notes@example.com>
```

Open the page and write your email: you get a link to come in. There are no passwords. Without `SMTP_URL` the link is written in the server log, which is enough if you are the only one.

In Settings, "Manage access" lets you invite others and close their access. `ALLOWED_EMAILS` does the same from the configuration.

The API gives nothing without a session. The files of the app itself can be downloaded by anyone: they are this repository.

## For everyone: `demo`

The same settings, with `MODE=demo`. Visitors can try it with the limits of `DEMO_PER_DAY` and `DEMO_MINUTES`, and their notes stay in their browser.

- `REGISTRATION=closed` (the default): people ask for access with a form, and you accept them in `/admin`.
- `REGISTRATION=open`: anyone who writes their email gets an account. You can still close one in `/admin`. It needs `SMTP_URL`.

The limits of the demo are counted by IP address, not enforced: the transcription runs in the visitor's browser, and someone who can program can skip them. What an account gives (saving notes, their audio and the AI) is closed in the server. It has not been tried with many users: the audio is kept inside the database, so watch its size.

## Behind a proxy

HTTPS is usually in a proxy in front (Caddy, nginx, Traefik or your hosting). It has to:

- pass the `Host` header as it comes, and add the visitor's address to `X-Forwarded-For`;
- leave the `Cross-Origin-*` and `Content-Security-Policy` headers alone: without them the transcription uses a single thread and is slower.

With Caddy this is enough:

```
notes.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

With two proxies, for example Cloudflare and yours, set `CLIENT_IP_HEADER=cf-connecting-ip`.

With Docker, `compose.yaml` publishes the port only to the same computer, which is where the proxy usually is. In Docker, `.env` is read by `env_file`.

## Changing from one way to another

Change `MODE` and start it again.

- From `local` to one with accounts: the notes go to the first administrator who signs in (`ADMIN_EMAILS`).
- From accounts to `local`: the notes of the accounts stay in the database, but are not shown. They come back when you change it back.

## Keep a copy, and update

Everything is in the database: notes, audio and accounts. Stop the server and copy the `data` folder, or the Docker volume.

To update: copy the data, then

```bash
git pull
pnpm install
pnpm build
```

and start it again. The database is updated on start. With Docker, `git pull` and `docker compose up -d --build`.

## Every setting

They are in [`.env.example`](../.env.example), each with its explanation. Copy it to `.env`.
