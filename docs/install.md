# Install kunkakunka

First decide who will use it. `MODE`, in `.env`, says so.

| | `local` | `private` | `demo` |
|---|---|---|---|
| For | You, on your computer or in your home network | You and the people you let in, on a server | Anyone who visits, on a public website |
| Signing in | There is no such thing | Needed for everything | Only to go past the limits |
| Limits | None | None | Without an account: 3 transcriptions a day, up to 15 minutes each |
| Who gets an account | – | Whoever you invite | With `REGISTRATION=closed`, whoever asks and you accept. With `REGISTRATION=open`, anyone |
| Needs | Nothing | HTTPS, a secret, an administrator and better a mail server | The same as `private` |

Without `MODE`, it is `local` if `BASE_URL` is localhost or is not set, and `private` if it is any other address. **Before putting a copy on a public address, set `MODE` and `BASE_URL` yourself:** if they are missing, the server believes it is at home, and some proxies hide that the visitors come from outside.

In every mode the transcription happens in the browser. The server only serves the app and the speech model, and keeps the notes.

## For yourself: `local`

You need [Node](https://nodejs.org) 22.18 or later and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/webreactiva/kunkakunka.git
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

1. Browsers only give the microphone to pages with HTTPS, so `http://192.168.1.10:3000` is not enough. The simplest way is a private network with certificates, such as [Tailscale](https://tailscale.com/kb/1312/serve) (`tailscale serve 3000`), or a proxy such as Caddy on the same computer.
2. Set `MODE=local` and `BASE_URL` to that address.

Never put a `local` copy behind an address that anyone can open, not even for a moment: with a proxy that does not say who is calling, it would answer everyone. For that there is `private`.

## For you and the people you let in: `private`

You need a server with [Node](https://nodejs.org) 22.18 or later and [pnpm](https://pnpm.io), or with Docker, and a domain with HTTPS (see [Behind a proxy](#behind-a-proxy)).

1. Get the code: `git clone https://github.com/webreactiva/kunkakunka.git && cd kunkakunka`
2. Write the settings in a file called `.env`, in that folder:

```ini
MODE=private
BASE_URL=https://notes.example.com
# openssl rand -base64 32
BETTER_AUTH_SECRET=
ADMIN_EMAILS=you@example.com
SMTP_URL=smtps://user:password@smtp.example.com
MAIL_FROM=kunkakunka <notes@example.com>
# Without Docker, so that only the proxy reaches it
HOST=127.0.0.1
```

   With Docker, leave `HOST` out.
3. Build and start it. With Docker, `SOURCE_COMMIT=$(git rev-parse HEAD) docker compose up -d --build`. Without it, `pnpm install && pnpm build`, and then something that keeps it running, such as a systemd service in `/etc/systemd/system/kunkakunka.service`:

   ```ini
   [Unit]
   After=network.target

   [Service]
   WorkingDirectory=/srv/kunkakunka
   ExecStart=/usr/bin/node serve.mjs
   User=kunkakunka
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```

   `which node` says the path for `ExecStart`. `User` has to exist and be able to write in the `data` folder. Then, `systemctl enable --now kunkakunka`.
4. Open `/api/health` in your domain: it has to say `"mode":"private"`.

Open the page and write your email, one of `ADMIN_EMAILS`: you get a link to come in. There are no passwords. Without `SMTP_URL` the link is written in the server log, which is enough if you are the only one. If no link comes, look at the log: it says so when the address has no access.

In Settings, "Manage access" lets you invite others and close their access. `ALLOWED_EMAILS` does the same from the configuration, after a restart.

The API gives nothing without a session. The files of the app itself can be downloaded by anyone: they are this repository.

## For everyone: `demo`

The same settings, with `MODE=demo`. Visitors can try it with the limits of `DEMO_PER_DAY` and `DEMO_MINUTES`, and their notes stay in their browser.

- `REGISTRATION=closed` (the default): people ask for access with a form, and you accept them in `/admin`.
- `REGISTRATION=open`: anyone who writes their email gets an account. You can still close one in `/admin`. It needs `SMTP_URL`.

The limits of the demo are counted by IP address, not enforced: the transcription runs in the visitor's browser, and someone who can program can skip them. What an account gives (saving notes, their audio and the AI) is closed in the server. It has not been tried with many users: the audio is kept inside the database, so watch its size.

## The AI

It is off until you set `AI_API_KEY`. Each person can spend `AI_DAILY_TOKENS` a day, 20,000 unless you say otherwise, in every mode: it is roughly an hour of talking. 0 is no limit. With `REGISTRATION=open` accounts are free, so set `AI_DAILY_TOKENS_ALL` too, for everyone together, and a spending limit in the key itself.

## Behind a proxy

If the proxy can be reached from the internet, `MODE` has to be `private` or `demo`.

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
- From accounts to `local`: the notes of the accounts stay in the database, but are not shown. They come back when you change it back. Before changing, open the app on each device and wait until it says everything is saved.
- From `REGISTRATION=open` to `closed`, or to `private`: those who already have an account keep it. Close in `/admin` the ones you do not want.

## Keep a copy, and update

Everything is in the database: notes, audio and accounts. Stop the server and copy the whole `data` folder, not only the `.db` file: the last changes can be in the one next to it. With Docker, `docker compose stop` and then `docker run --rm -v kunkakunka:/data -v "$PWD":/copy node:24-slim tar czf /copy/kunkakunka.tgz -C /data .`

To update: copy the data, then

```bash
git pull
pnpm install
pnpm build
```

and start it again. The database is updated on start. With Docker, `git pull` and `SOURCE_COMMIT=$(git rev-parse HEAD) docker compose up -d --build`. The commit is for the link to the source code in the About page, which the GPL asks for.

**From a version before `MODE` existed** (December 2026): they all worked as `demo` with `REGISTRATION=closed`. Set `MODE=demo` before updating, or the page will ask everyone to sign in.

## Every setting

They are in [`.env.example`](../.env.example), each with its explanation. Copy it to `.env`.
