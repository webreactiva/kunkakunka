import { createAtom, useSelector } from "@tanstack/react-store";
import { en } from "./en.ts";
import { es } from "./es.ts";

// To add a language: a file with the type Messages, and a line here
export const LOCALES = { en: { name: "English", messages: en }, es: { name: "Español", messages: es } };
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
export const errorText = (code: string) => messages().errors[code] ?? messages().errors.server;
