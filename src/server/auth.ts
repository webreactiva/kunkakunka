import { betterAuth } from "better-auth";
import { eq } from "drizzle-orm";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import { isAdmin, joined, mayEnter } from "./access.ts";
import { database } from "./db.ts";
import { env } from "./env.ts";
import { sendSignInLink } from "./mail.ts";
import { adoptLocal, deleteEverything } from "./notes.ts";
import * as schema from "./schema.ts";

async function create() {
  if (env.production && !env.secret) throw new Error("BETTER_AUTH_SECRET is required. Make one with: openssl rand -base64 32");
  return betterAuth({
    appName: "kunkakunka",
    baseURL: env.baseUrl,
    secret: env.secret ?? "development-only-secret-do-not-deploy",
    database: drizzleAdapter(await database(), { provider: "sqlite", schema }),
    // From serve.mjs. Without it, everybody would share the same limit of tries
    advanced: { ipAddress: { ipAddressHeaders: ["x-kunka-ip"] } },
    telemetry: { enabled: false },
    session: { expiresIn: 60 * 60 * 24 * 90, freshAge: 0 },
    user: { deleteUser: { enabled: true, beforeDelete: async (u) => {
      await deleteEverything(u.id);
      await (await database()).delete(schema.access).where(eq(schema.access.email, u.email));
    } } },
    // Links are asked for at /api/access, or sent by an administrator. Never here
    disabledPaths: ["/sign-in/magic-link"],
    // Again when the link is used: access may have been closed since it was sent
    databaseHooks: {
      user: { create: { before: async (u) => {
        if (!(await mayEnter(u.email))) return false;
        await joined(u.email);
        return { data: u };
      } } },
      session: { create: { before: async (s) => {
        const [u] = await (await database()).select({ email: schema.user.email }).from(schema.user).where(eq(schema.user.id, s.userId));
        if (!u || !(await mayEnter(u.email))) return false;
        // What was written here before there were accounts belongs to whoever runs it
        if (isAdmin(u.email)) await adoptLocal(s.userId);
        return { data: { ...s, ipAddress: null } };
      } } },
    },
    plugins: [magicLink({
      expiresIn: 24 * 60 * 60,
      storeToken: "hashed",
      // The link opens our own page, which then verifies it: mail scanners that follow links do not spend it
      async sendMagicLink({ email, token, metadata }) {
        await sendSignInLink(email, `${env.baseUrl}/signin?token=${encodeURIComponent(token)}`, metadata?.locale, !!metadata?.invite);
      },
    })],
  });
}

let made: ReturnType<typeof create> | undefined;
export const auth = () => (made ??= create().catch((e) => { made = undefined; throw e; }));
