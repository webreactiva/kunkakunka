import { blob, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Paragraph } from "../../shared/transcript.ts";

// Better Auth
const date = (name: string) => integer(name, { mode: "timestamp_ms" });
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: date("created_at").notNull(),
  updatedAt: date("updated_at").notNull(),
});
const owner = () => text("user_id").notNull().references(() => user.id, { onDelete: "cascade" });
export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  userId: owner(),
  token: text("token").notNull().unique(),
  expiresAt: date("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: date("created_at").notNull(),
  updatedAt: date("updated_at").notNull(),
}, (t) => [index("session_user").on(t.userId)]);
export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  userId: owner(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: date("access_token_expires_at"),
  refreshTokenExpiresAt: date("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: date("created_at").notNull(),
  updatedAt: date("updated_at").notNull(),
}, (t) => [index("account_user").on(t.userId)]);
export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: date("expires_at").notNull(),
  createdAt: date("created_at").notNull(),
  updatedAt: date("updated_at").notNull(),
}, (t) => [index("verification_identifier").on(t.identifier)]);

// Notes. `rev` grows with every change of the user: a device asks for what is above the last one it saw.
export const note = sqliteTable("note", {
  userId: owner(),
  id: text("id").notNull(),
  rev: integer("rev").notNull(),
  deleted: integer("deleted", { mode: "boolean" }).notNull().default(false),
  title: text("title").notNull().default(""),
  createdAt: integer("created_at").notNull().default(0),
  updatedAt: integer("updated_at").notNull().default(0),
  duration: integer("duration_ms").notNull().default(0),
  lang: text("lang"),
  peaks: text("peaks", { mode: "json" }).$type<number[]>(),
  paragraphs: text("paragraphs", { mode: "json" }).$type<Paragraph[]>(),
  audioId: text("audio_id"),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), index("note_rev").on(t.userId, t.rev)]);

// Audio lives in the database too, in pieces: one file to back up, and one URL to change to move it all
export const audio = sqliteTable("audio", {
  id: text("id").primaryKey(),
  userId: owner(),
  noteId: text("note_id").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  createdAt: integer("created_at").notNull(),
}, (t) => [index("audio_note").on(t.userId, t.noteId)]);
export const audioChunk = sqliteTable("audio_chunk", {
  audioId: text("audio_id").notNull().references(() => audio.id, { onDelete: "cascade" }),
  i: integer("i").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
}, (t) => [primaryKey({ columns: [t.audioId, t.i] })]);

// The closed beta. The administrators are not here: they come from ADMIN_EMAILS
export const access = sqliteTable("access", {
  email: text("email").primaryKey(),
  status: text("status", { enum: ["asked", "in", "out"] }).notNull(),
  message: text("message").notNull().default(""),
  locale: text("locale").notNull().default("en"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
/** Counters of the day for people without an account. The key is a code, see limits.ts. */
export const dailyUse = sqliteTable("daily_use", {
  key: text("key").notNull(),
  day: text("day").notNull(),
  n: integer("n").notNull(),
}, (t) => [primaryKey({ columns: [t.key, t.day] })]);

/** `n`: the tokens spent that day. */
export const aiUse = sqliteTable("ai_use", {
  userId: owner(),
  day: text("day").notNull(),
  n: integer("n").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.day] })]);
