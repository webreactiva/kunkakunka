import { signal, useSignal } from "../lib/signal.ts";
import { en } from "./en.ts";
import { es } from "./es.ts";

// To add a language: a file with the type Messages, and a line here
export const LOCALES = { en: { name: "English", messages: en }, es: { name: "Español", messages: es } };
export type Locale = keyof typeof LOCALES;
const KEY = "locale";

function initial(): Locale {
  if (typeof window === "undefined") return "en";
  const wanted = [localStorage.getItem(KEY), ...navigator.languages];
  for (const l of wanted) { const c = l?.slice(0, 2); if (c && c in LOCALES) return c as Locale; }
  return "en";
}
export const locale = signal<Locale>(initial());

export function setLocale(l: Locale) { localStorage.setItem(KEY, l); locale.set(l); }
export const messages = () => LOCALES[locale.get()].messages;
export function useI18n() { const l = useSignal(locale); return { t: LOCALES[l].messages, locale: l }; }
export const errorText = (code: string) => messages().errors[code] ?? messages().errors.server;
