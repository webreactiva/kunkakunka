import nodemailer from "nodemailer";
import { env } from "./env.ts";

const tail = {
  en: (url: string) => `${url}\n\nIt works once and expires in 24 hours. If it has expired, write your email on the access page and you will get another one.\n\nDo you use the installed app? Copy the link and paste it on the access page.\n\nIf you did not ask for it, ignore this email.`,
  es: (url: string) => `${url}\n\nSirve una sola vez y caduca en 24 horas. Si ha caducado, escribe tu correo en la página de acceso y te llegará otro.\n\n¿Usas la aplicación instalada? Copia el enlace y pégalo en la página de acceso.\n\nSi no lo has pedido tú, ignora este correo.`,
};
const texts = {
  en: { link: ["Your link to enter kunkakunka", "Open this link to enter kunkakunka:"], invite: ["You have access to kunkakunka", "You can now use the whole of kunkakunka: your notes and their audio, saved in your account and on all your devices. Open this link to enter:"] },
  es: { link: ["Tu enlace para entrar en kunkakunka", "Abre este enlace para entrar en kunkakunka:"], invite: ["Ya tienes acceso a kunkakunka", "Ya puedes usar kunkakunka completo: tus notas y su audio, guardados en tu cuenta y en todos tus dispositivos. Abre este enlace para entrar:"] },
};

const transport = env.smtpUrl ? nodemailer.createTransport(env.smtpUrl) : null;

export async function sendSignInLink(to: string, url: string, locale: unknown, invite: boolean) {
  const l = locale === "es" ? "es" : "en", [subject, first] = texts[l][invite ? "invite" : "link"];
  // Without SMTP the link goes to the server log, so a private install works without a mail server
  if (!transport) return void console.log(`[mail] SMTP_URL is not set. Sign-in link for ${to}: ${url}`);
  await transport.sendMail({ from: env.mailFrom, to, subject, text: `${first}\n\n${tail[l](url)}` });
}

/** To the administrators, in both languages: nobody has told us theirs. */
export async function sendNewRequest(to: string[], who: string, message: string) {
  if (!transport || !to.length) return void console.log("[mail] Someone has asked for access. See /admin");
  await transport.sendMail({ from: env.mailFrom, to, replyTo: who, subject: "kunkakunka: access request / solicitud de acceso", text: `${who}\n\n${message || "-"}\n\n${env.baseUrl}/admin` });
}
