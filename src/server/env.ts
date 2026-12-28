import type { Mode } from "../../shared/api.ts";

const e = process.env;
const num = (v: string | undefined, d: number) => (v && Number.isFinite(+v) ? +v : d);
const list = (v: string | undefined) => (v ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);
/** Of a limit: 0 is none. */
const upTo = (v: string | undefined, d: number) => num(v, d) || Infinity;
const baseUrl = (e.BASE_URL || "http://localhost:3000").replace(/\/$/, "");

/** How this copy is used. Without MODE: on this computer it is `local`, and with a public address nobody comes in without signing in. */
function chosen(): Mode {
  const m = e.MODE?.trim().toLowerCase();
  if (!m) return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(baseUrl).hostname) ? "local" : "private";
  if (m !== "local" && m !== "private" && m !== "demo") throw new Error(`MODE is "${m}". It can be local, private or demo.`);
  return m;
}
const mode = chosen(), demo = mode === "demo";

export const env = {
  mode,
  /** Anyone can make an account. Only next to the demo. */
  open: demo && e.REGISTRATION?.trim().toLowerCase() === "open",
  production: e.NODE_ENV === "production",
  baseUrl,
  secret: e.BETTER_AUTH_SECRET,
  databaseUrl: e.DATABASE_URL || "file:./data/kunkakunka.db",
  databaseToken: e.DATABASE_AUTH_TOKEN,
  smtpUrl: e.SMTP_URL,
  mailFrom: e.MAIL_FROM || "kunkakunka <no-reply@localhost>",
  adminEmails: list(e.ADMIN_EMAILS),
  allowedEmails: list(e.ALLOWED_EMAILS),
  demo: { minutes: num(e.DEMO_MINUTES, 15), perDay: num(e.DEMO_PER_DAY, 3) },
  maxAudioBytes: upTo(e.MAX_AUDIO_MB, demo ? 100 : 0) * 1e6,
  maxUserBytes: upTo(e.MAX_USER_MB, demo ? 1000 : 0) * 1e6,
  ai: { key: e.AI_API_KEY, url: (e.AI_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/$/, ""), model: e.AI_MODEL || "~openai/gpt-luna-latest", 
    /** Tokens a day: for each person, and for all of them together. */
    perDay: upTo(e.AI_DAILY_TOKENS, 20_000), perDayAll: upTo(e.AI_DAILY_TOKENS_ALL, 0),
  },
};
