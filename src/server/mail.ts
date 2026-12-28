import nodemailer from "nodemailer";
import { env } from "./env.ts";

const texts = {
  en: {
    subject: "Your link to sign in to kunkakunka",
    body: (url: string) => `Open this link to sign in to kunkakunka:\n\n${url}\n\nIt works once and expires in 15 minutes.\n\nDo you use the installed app? Copy the link and paste it on the sign-in screen.\n\nIf you did not ask for it, ignore this email.`,
  },
  es: {
    subject: "Tu enlace para entrar en kunkakunka",
    body: (url: string) => `Abre este enlace para entrar en kunkakunka:\n\n${url}\n\nSirve una sola vez y caduca en 15 minutos.\n\n¿Usas la aplicación instalada? Copia el enlace y pégalo en la pantalla de acceso.\n\nSi no lo has pedido tú, ignora este correo.`,
  },
};

const transport = env.smtpUrl ? nodemailer.createTransport(env.smtpUrl) : null;

export async function sendSignInLink(to: string, url: string, locale: unknown) {
  const t = texts[locale === "es" ? "es" : "en"];
  // Without SMTP the link goes to the server log, so a private install works without a mail server
  if (!transport) return void console.log(`[mail] SMTP_URL is not set. Sign-in link for ${to}: ${url}`);
  await transport.sendMail({ from: env.mailFrom, to, subject: t.subject, text: t.body(url) });
}
