const e = process.env;
const num = (v: string | undefined, d: number) => (v && Number.isFinite(+v) ? +v : d);

export const env = {
  production: e.NODE_ENV === "production",
  baseUrl: (e.BASE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  secret: e.BETTER_AUTH_SECRET,
  databaseUrl: e.DATABASE_URL ?? "file:./data/kunkakunka.db",
  databaseToken: e.DATABASE_AUTH_TOKEN,
  smtpUrl: e.SMTP_URL,
  mailFrom: e.MAIL_FROM ?? "kunkakunka <no-reply@localhost>",
  allowedEmails: (e.ALLOWED_EMAILS ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean),
  maxAudioBytes: num(e.MAX_AUDIO_MB, 100) * 1e6,
  maxUserBytes: num(e.MAX_USER_MB, 1000) * 1e6,
  ai: { key: e.AI_API_KEY, url: (e.AI_BASE_URL ?? "https://openrouter.ai/api/v1").replace(/\/$/, ""), model: e.AI_MODEL ?? "~openai/gpt-luna-latest", perDay: num(e.AI_DAILY_LIMIT, 50) },
};
