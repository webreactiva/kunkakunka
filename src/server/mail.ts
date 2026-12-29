import nodemailer from "nodemailer";
import { env } from "./env.ts";

export const MAIL_LOCALES = ["en", "es", "it", "pt"] as const;
type Lang = (typeof MAIL_LOCALES)[number];
const tail: Record<Lang, (url: string) => string> = {
  en: (url: string) => `${url}\n\nIt works once and expires in 24 hours. If it has expired, write your email on the access page and you will get another one.\n\nDo you use the installed app? Copy the link and paste it on the access page.\n\nIf you did not ask for it, ignore this email.`,
  es: (url: string) => `${url}\n\nSirve una sola vez y caduca en 24 horas. Si ha caducado, escribe tu correo en la página de acceso y te llegará otro.\n\n¿Usas la aplicación instalada? Copia el enlace y pégalo en la página de acceso.\n\nSi no lo has pedido tú, ignora este correo.`,
  it: (url: string) => `${url}\n\nFunziona una sola volta e scade dopo 24 ore. Se è scaduto, scrivi la tua email nella pagina di accesso e ne riceverai un altro.\n\nUsi l'app installata? Copia il link e incollalo nella pagina di accesso.\n\nSe non l'hai chiesto tu, ignora questa email.`,
  pt: (url: string) => `${url}\n\nEle funciona uma só vez e expira em 24 horas. Se expirou, escreva o seu e-mail na página de acesso e você receberá outro.\n\nVocê usa o aplicativo instalado? Copie o link e cole na página de acesso.\n\nSe não foi você que pediu, ignore este e-mail.`,
};
const texts: Record<Lang, Record<"link" | "invite", [string, string]>> = {
  en: { link: ["Your link to enter kunkakunka", "Open this link to enter kunkakunka:"], invite: ["You have access to kunkakunka", "You can now use the whole of kunkakunka: your notes and their audio, saved in your account and on all your devices. Open this link to enter:"] },
  es: { link: ["Tu enlace para entrar en kunkakunka", "Abre este enlace para entrar en kunkakunka:"], invite: ["Ya tienes acceso a kunkakunka", "Ya puedes usar kunkakunka completo: tus notas y su audio, guardados en tu cuenta y en todos tus dispositivos. Abre este enlace para entrar:"] },
  it: { link: ["Il tuo link per entrare in kunkakunka", "Apri questo link per entrare in kunkakunka:"], invite: ["Hai accesso a kunkakunka", "Ora puoi usare kunkakunka per intero: le tue note e il loro audio, salvati nel tuo account e su tutti i tuoi dispositivi. Apri questo link per entrare:"] },
  pt: { link: ["O seu link para entrar no kunkakunka", "Abra este link para entrar no kunkakunka:"], invite: ["Você tem acesso ao kunkakunka", "Agora você pode usar o kunkakunka completo: as suas notas e os áudios, salvos na sua conta e em todos os seus dispositivos. Abra este link para entrar:"] },
};

const transport = env.smtpUrl ? nodemailer.createTransport(env.smtpUrl) : null;

export async function sendSignInLink(to: string, url: string, locale: unknown, invite: boolean) {
  const l = MAIL_LOCALES.find((x) => x === locale) ?? "en", [subject, first] = texts[l][invite ? "invite" : "link"];
  // Without SMTP the link goes to the server log, so a private install works without a mail server
  if (!transport) return void console.log(`[mail] SMTP_URL is not set. Sign-in link for ${to}: ${url}`);
  await transport.sendMail({ from: env.mailFrom, to, subject, text: `${first}\n\n${tail[l](url)}` });
}

/** To the administrators, in English and Spanish: nobody has told us theirs. */
export async function sendNewRequest(to: string[], who: string, message: string) {
  if (!transport || !to.length) return void console.log("[mail] Someone has asked for access. See /admin");
  await transport.sendMail({ from: env.mailFrom, to, replyTo: who, subject: "kunkakunka: access request / solicitud de acceso", text: `${who}\n\n${message || "-"}\n\n${env.baseUrl}/admin` });
}
