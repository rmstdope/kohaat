import { expect, test } from "bun:test";
import { codeMail, mailerFromEnv, needsTls, noAccountMail, resetMail, smtpMailer } from "./mail";

/** Just enough of an SMTP server to receive one mail and remember what was said. */
function stubSmtp() {
  const heard: string[] = [];
  let data: string | undefined;
  const server = Bun.listen<{ buffer: string }>({
    hostname: "127.0.0.1",
    port: 0,
    socket: {
      open(socket) {
        socket.data = { buffer: "" };
        socket.write("220 stub\r\n");
      },
      data(socket, chunk) {
        socket.data.buffer += chunk.toString();
        let end: number;
        while ((end = socket.data.buffer.indexOf("\r\n")) !== -1) {
          const line = socket.data.buffer.slice(0, end);
          socket.data.buffer = socket.data.buffer.slice(end + 2);
          heard.push(line);
          if (data !== undefined) {
            if (line === ".") {
              data = undefined;
              socket.write("250 ok\r\n");
            }
          } else if (line.startsWith("DATA")) {
            data = "";
            socket.write("354 go on\r\n");
          } else if (line.startsWith("QUIT")) socket.end("221 bye\r\n");
          else socket.write("250 ok\r\n");
        }
      },
    },
  });
  return { url: `smtp://127.0.0.1:${server.port}`, heard, stop: () => server.stop(true) };
}

test("the mail has the code in its subject and text, in the agreed words", () => {
  const { subject, text, html } = codeMail("482913");
  expect(subject).toBe("482 913 är din kod till Kohaat");
  expect(text).toBe(
    "Skriv koden på Kohaat:\n\n482 913\n\nKoden gäller i 30 minuter.\n\n" +
      "Har du inte försökt skapa ett konto på Kohaat? Då behöver du inte göra något. Ge inte koden till någon.\n",
  );
  expect(html).toContain("482 913");
});

test("sends one mail over SMTP, from Kohaat to the one address", async () => {
  const smtp = stubSmtp();
  try {
    await smtpMailer(smtp.url, "kod@example.com").sendCode("karin.holm@example.com", "482913");
    expect(smtp.heard).toContain("MAIL FROM:<kod@example.com>");
    expect(smtp.heard.filter((line) => line.startsWith("RCPT"))).toEqual(["RCPT TO:<karin.holm@example.com>"]);
    expect(smtp.heard).toContain("From: Kohaat <kod@example.com>");
    expect(smtp.heard.some((line) => line.startsWith("Subject:") && line.includes("482_913"))).toBe(true);
  } finally {
    smtp.stop();
  }
});

test("a service that cannot be reached is a failure", async () => {
  await expect(smtpMailer("smtp://127.0.0.1:1", "kod@example.com").sendCode("a@example.com", "000000")).rejects.toThrow();
});

test.each(["mail.example.com", "smtps://user:100%@mail.example.com"])("an unusable SMTP_URL %p runs without mail", (url) => {
  expect(mailerFromEnv({ SMTP_URL: url, MAIL_FROM: "kod@example.com" })).toBeUndefined();
});

test("TLS is required wherever the mail leaves this machine", () => {
  expect(needsTls(new URL("smtp://mail.example.com:587"))).toBe(true);
  expect(needsTls(new URL("smtps://mail.example.com:465"))).toBe(false); // TLS from the start
  for (const local of ["smtp://localhost:25", "smtp://127.0.0.1:25", "smtp://[::1]:25"]) expect(needsTls(new URL(local))).toBe(false);
});

test("there is mail only when the environment sets it up; the log only outside production", async () => {
  expect(mailerFromEnv({})).toBeUndefined();
  expect(mailerFromEnv({ SMTP_URL: "smtps://a:b@mail.example.com" })).toBeUndefined();
  expect(mailerFromEnv({ NODE_ENV: "production", SMTP_URL: "smtps://a:b@mail.example.com", MAIL_FROM: "kod@example.com" })).toBeDefined();
  expect(mailerFromEnv({ MAIL_FAKE: "console" })).toBeDefined();
  expect(mailerFromEnv({ NODE_ENV: "production", MAIL_FAKE: "console" })).toBeUndefined();
});

test("the mail for a new password has the code and the agreed words", () => {
  const { subject, text, html } = resetMail("482913");
  expect(subject).toBe("482 913 är din kod till Kohaat");
  expect(text).toBe(
    "Skriv koden på Kohaat för att välja ett nytt lösenord:\n\n482 913\n\nKoden gäller i 30 minuter.\n\n" +
      "Har du inte bett om ett nytt lösenord? Då behöver du inte göra något. Inget ändras. Ge inte koden till någon.\n",
  );
  expect(html).toContain("482 913");
});

test("the mail to an address without an account says so, without a code", () => {
  const { subject, text, html } = noAccountMail();
  expect(subject).toBe("Det finns inget konto med din adress på Kohaat");
  expect(text).toBe(
    "Någon har bett om ett nytt lösenord till Kohaat med den här adressen, men den har inget konto.\n\n" +
      "Var det du? Försök med en annan adress, eller skapa ett konto på Kohaat.\n\n" +
      "Var det inte du? Då behöver du inte göra något.\n",
  );
  expect(html).not.toMatch(/\d{3}/);
});

test("both mails for a new password go over SMTP to the one address", async () => {
  const smtp = stubSmtp();
  try {
    const mailer = smtpMailer(smtp.url, "kod@example.com");
    await mailer.sendResetCode("karin.holm@example.com", "482913");
    await mailer.sendNoAccount("ingen@example.com");
    expect(smtp.heard.filter((line) => line.startsWith("RCPT"))).toEqual([
      "RCPT TO:<karin.holm@example.com>",
      "RCPT TO:<ingen@example.com>",
    ]);
  } finally {
    smtp.stop();
  }
});
