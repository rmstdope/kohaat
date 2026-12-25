/** Sending the codes, and the mail to an address that asked for a new password but has no account. */
import nodemailer from "nodemailer";
import { texts } from "../client/texts";

export interface Mailer {
  /** Throws when the mail could not be sent. */
  sendCode(to: string, code: string): Promise<void>;
  /** The code for choosing a new password. */
  sendResetCode(to: string, code: string): Promise<void>;
  sendNoAccount(to: string): Promise<void>;
}

interface Mail {
  subject: string;
  text: string;
  html: string;
}

const TIMEOUT_MS = 10_000;

const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

const paragraphs = (parts: string[]) => parts.map((part) => `<p>${part}</p>`).join("");

function withCode(code: string, intro: string, after: string[]): Mail {
  const shown = spaced(code);
  return {
    subject: texts.mail.subject(shown),
    text: [intro, shown, ...after].join("\n\n") + "\n",
    html:
      `<p>${intro}</p>` +
      `<p style="font-size:32px;font-weight:700;letter-spacing:.12em">${shown}</p>` +
      paragraphs(after),
  };
}

/** The mail, the same whoever it goes to. It never holds anything somebody typed. */
export function codeMail(code: string): Mail {
  const { intro, valid, ignore } = texts.mail;
  return withCode(code, intro, [valid, ignore]);
}

export function resetMail(code: string): Mail {
  return withCode(code, texts.resetMail.intro, [texts.mail.valid, texts.resetMail.ignore]);
}

export function noAccountMail(): Mail {
  const { subject, body } = texts.noAccountMail;
  return { subject, text: body.join("\n\n") + "\n", html: paragraphs(body) };
}

/** Without TLS from the start it has to be turned on before anything is said; only this machine is spared. */
export const needsTls = (target: URL) =>
  target.protocol !== "smtps:" && !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);

/** Sends through any mail service that speaks SMTP. `url` is smtps://user:password@host:465. */
export function smtpMailer(url: string, from: string): Mailer {
  const target = new URL(url);
  if (!["smtp:", "smtps:"].includes(target.protocol) || !target.hostname) throw new Error("Not an SMTP address");
  const transport = nodemailer.createTransport({
    host: target.hostname,
    port: Number(target.port) || (target.protocol === "smtps:" ? 465 : 587),
    secure: target.protocol === "smtps:",
    requireTLS: needsTls(target),
    auth: target.username
      ? { user: decodeURIComponent(target.username), pass: decodeURIComponent(target.password) }
      : undefined,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  const send = async (to: string, mail: Mail) => {
    await transport.sendMail({ from: { name: "Kohaat", address: from }, to: { name: "", address: to }, ...mail });
  };
  return {
    sendCode: (to, code) => send(to, codeMail(code)),
    sendResetCode: (to, code) => send(to, resetMail(code)),
    sendNoAccount: (to) => send(to, noAccountMail()),
  };
}

/**
 * The mail set up by the environment, or undefined when there is none. Outside
 * production the mail can be written to the log instead of being sent.
 */
export function mailerFromEnv(env: Record<string, string | undefined>): Mailer | undefined {
  const { NODE_ENV, MAIL_FAKE, SMTP_URL, MAIL_FROM } = env;
  if (NODE_ENV !== "production" && MAIL_FAKE) {
    const log = async (to: string, mail: Mail) => console.log(`To ${to}: ${mail.subject}`);
    return {
      sendCode: (to, code) => log(to, codeMail(code)),
      sendResetCode: (to, code) => log(to, resetMail(code)),
      sendNoAccount: (to) => log(to, noAccountMail()),
    };
  }
  if (!SMTP_URL || !MAIL_FROM) return undefined;
  try {
    return smtpMailer(SMTP_URL, MAIL_FROM);
  } catch {
    // Neither the address nor the error is written out: they hold the password.
    console.error("SMTP_URL cannot be read; it is smtps://user:password@host:465, the password percent-encoded.");
    return undefined;
  }
}
