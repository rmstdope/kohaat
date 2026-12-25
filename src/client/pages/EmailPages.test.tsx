import { describe, expect, test } from "bun:test";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { texts } from "../texts";
import { CodeView } from "./CodePage";
import { EmailLoginView } from "./EmailLoginPage";
import { LoginView } from "./LoginPage";
import { SignupView } from "./SignupPage";

const nothing = () => {};
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const render = (element: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{element}</MemoryRouter>);

test("the login page offers email beneath Google, only where mail can be sent", () => {
  const html = render(<LoginView busy={false} onContinue={nothing} onEmail={nothing} />);
  expect(text(html)).toContain("|Fortsätt med Google|Fortsätt med e\u2011post|Har du inget konto");
  expect(render(<LoginView busy={false} onContinue={nothing} />)).not.toContain("e\u2011post");
});

const login = (props: Partial<ComponentProps<typeof EmailLoginView>> = {}) =>
  render(
    <EmailLoginView email="" password="" busy={false} onEmail={nothing} onPassword={nothing} onSubmit={nothing} onCreate={nothing} onForgot={nothing} {...props} />,
  );

describe("logging in with email", () => {
  test("empty: its words, and fields a password manager knows", () => {
    const html = login();
    expect(text(html)).toBe(
      "|Kohaat|Logga in med e\u2011post|E-post|Lösenord|Visa|Logga in|Glömt lösenordet? |Välj ett nytt|Inget konto än? |Skapa konto|Tillbaka|",
    );
    expect(html).toMatch(/<input[^>]*type="email"[^>]*autoComplete="username"/);
    expect(html).toMatch(/<input[^>]*type="password"[^>]*autoComplete="current-password"/);
    expect(html).toContain('href="/login"');
  });

  test("waiting: the button cannot be pressed again", () => {
    expect(login({ busy: true })).toMatch(/<button[^>]*type="submit"[^>]*disabled=""[^>]*>Loggar in …<\/button>/);
  });

  test("an error is above the fields, where a screen reader hears it", () => {
    const html = login({ error: texts.errors["login-failed"] });
    expect(html).toMatch(/role="alert"><p class="error">Fel e-postadress eller lösenord\. Brukar du logga in med Google\?/);
  });
});

const signup = (props: Partial<ComponentProps<typeof SignupView>> = {}) =>
  render(<SignupView name="" email="" password="" problems={{}} busy={false} onChange={nothing} onSubmit={nothing} onBack={nothing} {...props} />);

describe("signing up", () => {
  test("empty: one name, the address and one password, each with its hint", () => {
    const html = signup();
    expect(text(html)).toBe(
      "|Kohaat|Skapa konto med e\u2011post|Ditt namn|Så ser andra vem som har gjort ett quiz du delar.|E-post|Du får en kod dit.|" +
        "Lösenord|Visa|Minst 8 tecken.|Skapa konto|Så används dina uppgifter|Tillbaka|",
    );
    expect(html).toMatch(/autoComplete="new-password"/);
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/login/email"');
  });

  test("while the mail is being sent", () => {
    expect(signup({ busy: true })).toMatch(/<button[^>]*disabled=""[^>]*>Skickar koden …<\/button>/);
  });

  test("something to correct is said under its field, and the field is marked", () => {
    const html = signup({ problems: { name: "missing", email: "invalid", password: "short" } });
    expect(text(html)).toContain("|Så ser andra vem som har gjort ett quiz du delar.|Skriv ditt namn.|");
    expect(text(html)).toContain("|Du får en kod dit.|Skriv en giltig e-postadress.|");
    expect(text(html)).toContain("|Minst 8 tecken.|Lösenordet måste vara minst 8 tecken.|");
    expect(html.match(/aria-invalid="true"/g)).toHaveLength(3);
    expect(text(signup({ problems: { name: "long" } }))).toContain("|Namnet får vara högst 30 tecken.|");
  });

  test("a mail that could not be sent keeps what was typed", () => {
    const html = signup({ name: "Karin", error: texts.errors["too-many-codes"] });
    expect(text(html)).toContain("|Vi har redan skickat flera koder. Vänta en timme och försök igen.|Ditt namn|");
    expect(html).toContain('value="Karin"');
  });
});

const code = (props: Partial<ComponentProps<typeof CodeView>> = {}) =>
  render(
    <CodeView
      email="karin.holm@example.com"
      unconfirmed={false}
      code=""
      busy={false}
      resent={false}
      waiting={false}
      onCode={nothing}
      onSubmit={nothing}
      onResend={nothing}
      onChangeAddress={nothing}
      {...props}
    />,
  );
const SENT = "|Vi har skickat en kod till |karin.holm@example.com|. Den gäller i 30 minuter.|";
const HELP = "|Inget mejl? Titta i skräpposten, eller |skicka en ny kod|.|Fel adress? |Ändra den|.|Tillbaka|";

describe("typing the code", () => {
  test("after signing up", () => {
    const html = code();
    expect(text(html)).toBe(`|Kohaat|Skriv koden från mejlet${SENT}Kod|Fortsätt${HELP}`);
    expect(html).toMatch(/inputMode="numeric"/);
    expect(html).toMatch(/autoComplete="one-time-code"/);
  });

  test("after logging in to an account that was never confirmed", () => {
    expect(text(code({ unconfirmed: true }))).toContain(
      "|Du behöver bekräfta din adress innan du kan logga in. Vi har skickat en ny kod till |karin.holm@example.com|. Den gäller i 30 minuter.|",
    );
  });

  test("a wrong code", () => {
    expect(text(code({ error: texts.errors["code-wrong"] }))).toContain(`${SENT}Fel kod. Försök igen.|Kod|`);
  });

  test("a new code was sent: a line says so, and for a minute there is no link", () => {
    const html = code({ resent: true, waiting: true });
    expect(html).toMatch(/role="status"><p class="notice">Vi har skickat en ny kod\. Den gamla gäller inte längre\./);
    expect(text(html)).toContain("|Inget mejl? Titta i skräpposten. Du kan skicka en ny kod om en minut.|");
    expect(text(html)).not.toContain("|skicka en ny kod|");
  });
});
