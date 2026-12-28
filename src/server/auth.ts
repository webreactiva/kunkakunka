import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import { database } from "./db.ts";
import { env } from "./env.ts";
import { sendSignInLink } from "./mail.ts";
import { deleteEverything } from "./notes.ts";
import * as schema from "./schema.ts";

async function create() {
  if (env.production && !env.secret) throw new Error("BETTER_AUTH_SECRET is required. Make one with: openssl rand -base64 32");
  return betterAuth({
    appName: "kunkakunka",
    baseURL: env.baseUrl,
    secret: env.secret ?? "development-only-secret-do-not-deploy",
    database: drizzleAdapter(await database(), { provider: "sqlite", schema }),
    telemetry: { enabled: false },
    session: { expiresIn: 60 * 60 * 24 * 90, freshAge: 0 },
    user: { deleteUser: { enabled: true, beforeDelete: (u) => deleteEverything(u.id) } },
    plugins: [magicLink({
      expiresIn: 15 * 60,
      storeToken: "hashed",
      // The link opens our own page, which then verifies it: mail scanners that follow links do not spend it
      async sendMagicLink({ email, token, metadata }) {
        if (env.allowedEmails.length && !env.allowedEmails.includes(email.toLowerCase())) return;
        await sendSignInLink(email, `${env.baseUrl}/signin?token=${encodeURIComponent(token)}`, metadata?.locale);
      },
    })],
  });
}

let made: ReturnType<typeof create> | undefined;
export const auth = () => (made ??= create().catch((e) => { made = undefined; throw e; }));
