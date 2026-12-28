import type { Edit, Paragraph } from "./transcript.ts";

/** A note as it travels between the device and the account. */
export interface NoteData {
  title: string;
  createdAt: number;
  updatedAt: number;
  duration: number;
  /** Spoken language, or null if it has not been transcribed. */
  lang: string | null;
  peaks: number[];
  /** Null until it is transcribed. */
  paragraphs: Paragraph[] | null;
}
export interface AudioRef { id: string; mime: string; size: number }
export type SyncedNote = { id: string; rev: number } & ({ deleted: true } | ({ deleted: false; audio: AudioRef | null } & NoteData));

export interface SyncPage { notes: SyncedNote[]; cursor: number; more: boolean; /** The newest version of the account. Below what a device has seen: an older copy of the database was put back. */ last: number }
export interface PutNote { baseRev: number; note: NoteData }
export interface PutAudio { id: string; mime: string; size: number }
/** What can be done without an account. A limit of 0 is no limit. `left`: transcriptions left today. */
export interface Demo { minutes: number; perDay: number; left: number }
/** `local`: no accounts, for whoever is at this computer. `private`: only for those who sign in. `demo`: a taste for everyone, and accounts. */
export type Mode = "local" | "private" | "demo";
/** `open`: anyone can make an account. */
export interface Config { mode: Mode; open: boolean; ai: boolean; demo: Demo; admin: boolean }
export interface Person { email: string; status: "asked" | "in" | "out"; message: string; createdAt: number; entered: boolean }
export interface People { people: Person[]; /** Without it, links go to the server log. */ mail: boolean }
export interface CorrectRequest { paragraphs: string[]; lang: string | null; glossary: string }
export interface CorrectResponse { edits: Edit[] }

export const CHUNK = 512 * 1024;
export type ApiError = "unauthorized" | "not-found" | "conflict" | "invalid" | "too-large" | "quota" | "ai-off" | "ai-limit" | "ai-long" | "ai-failed" | "not-allowed" | "demo-limit" | "ask-limit" | "mail-failed" | "not-local";
