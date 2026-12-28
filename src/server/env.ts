const e = process.env;
const num = (v: string | undefined, d: number) => (v && Number.isFinite(+v) ? +v : d);
const list = (v: string | undefined) => (v ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);

export const env = {
  production: e.NODE_ENV === "production",
  baseUrl: (e.BASE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  secret: e.BETTER_AUTH_SECRET,
  databaseUrl: e.DATABASE_URL ?? "file:./data/kunkakunka.db",
  databaseToken: e.DATABASE_AUTH_TOKEN,
  smtpUrl: e.SMTP_URL,
  mailFrom: e.MAIL_FROM ?? "kunkakunka <no-reply@localhost>",
  adminEmails: list(e.ADMIN_EMAILS),
  allowedEmails: list(e.ALLOWED_EMAILS),
  demo: { minutes: num(e.DEMO_MINUTES, 15), perDay: num(e.DEMO_PER_DAY, 3) },
  maxAudioBytes: num(e.MAX_AUDIO_MB, 100) * 1e6,
  maxUserBytes: num(e.MAX_USER_MB, 1000) * 1e6,
  ai: { key: e.AI_API_KEY, url: (e.AI_BASE_URL ?? "https://openrouter.ai/api/v1").replace(/\/$/, ""), model: e.AI_MODEL ?? "~openai/gpt-luna-latest", perDay: num(e.AI_DAILY_LIMIT, 50) },
};
