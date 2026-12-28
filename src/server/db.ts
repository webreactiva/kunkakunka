import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createClient, type Client, type Transaction } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { env } from "./env.ts";
import * as schema from "./schema.ts";

// file:… is a local SQLite file; libsql://… is Turso or any libSQL server. Nothing else changes.
async function open() {
  const local = env.databaseUrl.startsWith("file:");
  if (local) mkdirSync(dirname(env.databaseUrl.slice(5)), { recursive: true });
  const remote = createClient({ url: env.databaseUrl, authToken: env.databaseToken });
  const client = local ? oneAtATime(remote) : remote;
  if (local) await client.execute("PRAGMA journal_mode = WAL");
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: process.env.MIGRATIONS_DIR ?? "./migrations" });
  return db;
}

/** With a file, a transaction holds a connection of its own and any other write fails with SQLITE_BUSY. So they queue. */
function oneAtATime(client: Client): Client {
  let last = Promise.resolve();
  const turn = () => {
    let release!: () => void;
    const before = last;
    last = new Promise<void>((ok) => { release = ok; });
    return before.then(() => release);
  };
  const queued = <A extends unknown[], R>(f: (...a: A) => Promise<R>) => async (...a: A) => {
    const release = await turn();
    try { return await f(...a); } finally { release(); }
  };
  const over = {
    execute: queued(client.execute.bind(client) as Client["execute"]),
    batch: queued(client.batch.bind(client)),
    migrate: queued(client.migrate.bind(client)),
    executeMultiple: queued(client.executeMultiple.bind(client)),
    async transaction(...a: [never?]) {
      const release = await turn();
      let tx: Transaction;
      try { tx = await client.transaction(...a); } catch (e) { release(); throw e; }
      const ending = (name: "commit" | "rollback") => async () => { try { await tx[name](); } finally { release(); } };
      const ends: Record<PropertyKey, unknown> = { commit: ending("commit"), rollback: ending("rollback"), close: () => { tx.close(); release(); } };
      return new Proxy(tx, { get: (t, k) => ends[k] ?? bound(t, k) });
    },
  } as Record<PropertyKey, unknown>;
  return new Proxy(client, { get: (t, k) => over[k] ?? bound(t, k) });
}
const bound = (t: object, k: PropertyKey) => { const v = Reflect.get(t, k); return typeof v === "function" ? v.bind(t) : v; };

let opened: ReturnType<typeof open> | undefined;
export const database = () => (opened ??= open().catch((e) => { opened = undefined; throw e; }));
export type Db = Awaited<ReturnType<typeof open>>;
