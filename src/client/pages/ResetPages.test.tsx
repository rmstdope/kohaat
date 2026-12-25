import { describe, expect, test } from "bun:test";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { texts } from "../texts";
import { ForgotView } from "./ForgotPage";
import { NewPasswordView } from "./NewPasswordPage";
import { ResetCodeView } from "./ResetCodePage";

const nothing = () => {};
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const render = (element: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{element}</MemoryRouter>);

const forgot = (props: Partial<ComponentProps<typeof ForgotView>> = {}) =>
  render(<ForgotView email="eva.lind@example.com" busy={false} onEmail={nothing} onSubmit={nothing} {...props} />);
const ASK = "|E-post|Du får en kod dit. Sedan väljer du ett nytt lösenord.|";

describe("asking for a new password", () => {
  test("opened: the address brought along, focused, and the way back to logging in", () => {
    const html = forgot();
    expect(text(html)).toBe(`|Kohaat|Glömt lösenordet?${ASK}Skicka kod|Tillbaka|`);
    expect(html).toMatch(/<input[^>]*type="email"[^>]*autoComplete="username"[^>]*autofocus=""[^>]*value="eva.lind@example.com"/i);
    expect(html).toContain('href="/login/email"');
  });

  test("while sending, the button cannot be pressed again", () => {
    expect(forgot({ busy: true })).toMatch(/<button[^>]*disabled=""[^>]*>Skickar koden …<\/button>/);
  });

  test("something to correct is said under the field", () => {
    const html = forgot({ invalid: true });
    expect(text(html)).toContain(`${ASK}Skriv en giltig e-postadress.|`);
    expect(html).toContain('aria-invalid="true"');
  });

  test("why nothing was sent, where a screen reader hears it", () => {
    expect(forgot({ error: texts.errors["reset-late"] })).toMatch(/role="alert"><p class="error">Det tog för lång tid\. Skicka en ny kod\./);
  });
});

const code = (props: Partial<ComponentProps<typeof ResetCodeView>> = {}) =>
  render(
    <ResetCodeView
      email="eva.lind@example.com"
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

describe("typing the code for a new password", () => {
  test("opened: it promises a code only if the address has an account", () => {
    const html = code();
    expect(text(html)).toBe(
      "|Kohaat|Skriv koden från mejlet|Vi har skickat ett mejl till |eva.lind@example.com|. Har adressen ett konto finns det en kod i mejlet. Den gäller i 30 minuter.|" +
        "Kod|Fortsätt|Inget mejl? Titta i skräpposten, eller |skicka en ny kod|.|Fel adress? |Ändra den|.|Tillbaka|",
    );
    expect(html).toMatch(/autoComplete="one-time-code"/);
    expect(html).toContain('href="/login/email"');
  });

  test("a new mail was sent", () => {
    const html = code({ resent: true, waiting: true });
    expect(html).toMatch(/role="status"><p class="notice">Vi har skickat ett nytt mejl\. Den gamla koden gäller inte längre\./);
    expect(text(html)).toContain("|Inget mejl? Titta i skräpposten. Du kan skicka en ny kod om en minut.|");
  });
});

const password = (props: Partial<ComponentProps<typeof NewPasswordView>> = {}) =>
  render(
    <NewPasswordView email="eva.lind@example.com" password="" busy={false} onPassword={nothing} onSubmit={nothing} onBack={nothing} {...props} />,
  );

describe("choosing the new password", () => {
  test("opened: one field, focused, that a password manager saves for the address", () => {
    const html = password();
    expect(text(html)).toBe("|Kohaat|Välj ett nytt lösenord|Nytt lösenord|Visa|Minst 8 tecken.|Spara|Tillbaka|");
    expect(html).toMatch(/<input[^>]*autoComplete="username"[^>]*hidden=""[^>]*value="eva.lind@example.com"/);
    expect(html).toMatch(/<input[^>]*type="password"[^>]*autoComplete="new-password"[^>]*autofocus=""/i);
    expect(html).toContain('href="/login/email"');
  });

  test("while saving", () => {
    expect(password({ busy: true })).toMatch(/<button[^>]*disabled=""[^>]*>Sparar …<\/button>/);
  });

  test("too short, and a save that failed keeps the password", () => {
    expect(text(password({ short: true }))).toContain("|Minst 8 tecken.|Lösenordet måste vara minst 8 tecken.|");
    const html = password({ password: "nytt-losen", error: texts.unknownError });
    expect(text(html)).toContain("|Något gick fel. Försök igen.|Nytt lösenord|");
    expect(html).toContain('value="nytt-losen"');
  });
});
