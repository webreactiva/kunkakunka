import { createAtom, useSelector } from "@tanstack/react-store";
import { en } from "./en.ts";
import { es } from "./es.ts";
import { it } from "./it.ts";
import { pt } from "./pt.ts";

// To add a language: a file with the type Messages, and a line here and in `MAIL_LOCALES`, in src/server/mail.ts
export const LOCALES = { en: { name: "English", messages: en }, es: { name: "Español", messages: es }, it: { name: "Italiano", messages: it }, pt: { name: "Português", messages: pt } };
export type Locale = keyof typeof LOCALES;
const KEY = "locale";

/** English, until someone chooses another language here. */
function initial(): Locale {
  const l = typeof window === "undefined" ? null : localStorage.getItem(KEY);
  return l && l in LOCALES ? (l as Locale) : "en";
}
export const locale = createAtom<Locale>(initial());

export function setLocale(l: Locale) { localStorage.setItem(KEY, l); locale.set(l); }
export const messages = () => LOCALES[locale.get()].messages;
export function useI18n() { const l = useSelector(locale); return { t: LOCALES[l].messages, locale: l }; }
/** The name of a language, from its code, in the language of the app. */
export function langName(code: string, l: string) {
  let name = code;
  try { name = new Intl.DisplayNames(l, { type: "language" }).of(code) ?? code; } catch { /* not a code */ }
  return name.slice(0, 1).toLocaleUpperCase(l) + name.slice(1);
}
export const errorText = (code: string) => messages().errors[code] ?? messages().errors.server;
