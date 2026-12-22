import { resolve } from "node:path";
import { startApp } from "./app";
import { googleFromEnv } from "./google";
import { mailerFromEnv } from "./mail";

const { ADMIN_EMAIL, CONTACT_EMAIL } = process.env;
const google = googleFromEnv(process.env);
if (!google) console.warn("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not both set: nobody can log in with Google.");
const mailer = mailerFromEnv(process.env);
if (!mailer) console.warn("No mail service is set up (SMTP_URL and MAIL_FROM): nobody can make an account with email.");
if (!ADMIN_EMAIL) console.warn("ADMIN_EMAIL is not set: there is no admin.");
if (!CONTACT_EMAIL) console.warn("CONTACT_EMAIL is not set: the page about personal data gives no contact address.");

const app = await startApp({
  port: Number(process.env.PORT ?? 8080),
  dataDir: resolve(process.env.DATA_DIR ?? "./data"),
  revision: process.env.REVISION ?? "development",
  // Unset in development, where Vite serves the client.
  staticDir: process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : undefined,
  google,
  mailer,
  adminEmail: ADMIN_EMAIL,
  contactEmail: CONTACT_EMAIL,
});

console.log(`Kohaat listening on ${app.url}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void app.stop().then(() => process.exit(0));
  });
}
