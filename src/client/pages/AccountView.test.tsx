import { describe, expect, test } from "bun:test";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { AccountDetails } from "../../shared/api";
import { texts } from "../texts";
import { AccountView, namesMatch } from "./AccountView";

const nothing = () => {};
const karin: AccountDetails = { name: "Karin", email: "karin@example.com", isAdmin: false, hasPassword: true, quizCount: 7, sharedCount: 3 };
const now = new Date(2026, 11, 26, 15).getTime();
const chatgpt = { id: 2, name: "ChatGPT", connectedAt: now - 1000, lastUsedAt: now, canChange: true };
const claude = { id: 1, name: "Claude Code", connectedAt: new Date(2026, 10, 3).getTime(), lastUsedAt: new Date(2026, 10, 12).getTime(), canChange: true };
const render = (props: Partial<ComponentProps<typeof AccountView>> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <AccountView
        details={karin}
        assistants={[]}
        addMore={false}
        address="https://kohaat.rmstdope.eu/mcp"
        now={now}
        busy={false}
        name="Karin"
        current=""
        next=""
        typed=""
        onOpen={nothing}
        onCancel={nothing}
        onName={nothing}
        onSaveName={nothing}
        onCurrent={nothing}
        onNext={nothing}
        onSavePassword={nothing}
        onForgot={nothing}
        onTyped={nothing}
        onRemove={nothing}
        onCopy={nothing}
        onAddMore={nothing}
        onDisconnect={nothing}
        {...props}
      />
    </MemoryRouter>,
  );
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

describe("the page, with every row closed", () => {
  test("a name, a password and the way to delete, each with a button", () => {
    expect(text(render())).toBe(
      "|Mitt konto|Namn|Karin|Ändra|Lösenord|••••••••|Ändra|AI-assistenter|Låt en AI-assistent läsa och ändra dina quiz.|Anslut|Ta bort kontot|Alla dina quiz tas också bort.|Ta bort|",
    );
  });

  test("somebody who only uses Google has no password to change, and no button for it", () => {
    const html = render({ details: { ...karin, hasPassword: false } });
    expect(text(html)).toBe(
      "|Mitt konto|Namn|Karin|Ändra|Lösenord|Du har inget. Du loggar in med Google.|AI-assistenter|Låt en AI-assistent läsa och ändra dina quiz.|Anslut|Ta bort kontot|Alla dina quiz tas också bort.|Ta bort|",
    );
  });

  test("the administrator's account is not to be deleted, and says why", () => {
    const html = render({ details: { ...karin, isAdmin: true } });
    expect(text(html)).toEndWith("|Ta bort kontot|Du är administratör. Ditt konto går inte att ta bort.|");
    expect(html).not.toContain("data-focus=\"delete-button\"");
  });

  test("while it is read, and when it could not be", () => {
    expect(text(render({ details: undefined }))).toBe("|Mitt konto|Laddar …|");
    expect(text(render({ details: undefined, loadError: "Något gick fel. Försök igen." }))).toBe("|Mitt konto|Något gick fel. Försök igen.|");
  });

  test("the buttons say which row they open, and that it is closed", () => {
    expect(render()).toMatch(/<button[^>]*aria-expanded="false"[^>]*data-focus="name-button"[^>]*>Ändra<\/button>/);
  });

  test("a long name wraps in its row", () => {
    expect(render({ details: { ...karin, name: "Karin-Margareta af Ugglas-Holm" } })).toContain('class="account-value muted"');
  });

  test("\"Ta bort\" is red, and the other buttons are not", () => {
    const html = render();
    expect(html).toMatch(/<button[^>]*class="quiet danger"[^>]*data-focus="delete-button"/);
    expect(html).toMatch(/<button[^>]*class="quiet"[^>]*data-focus="name-button"/);
    expect(html).toMatch(/<button[^>]*class="quiet"[^>]*data-focus="password-button"/);
  });
});

describe("the name", () => {
  test("opened: today's name is in the field, with its hint and both buttons", () => {
    const html = render({ open: "name" });
    expect(text(html)).toContain("|Namn|Ditt namn|Så ser andra vem som har gjort ett quiz du delar.|Spara|Avbryt|Lösenord|");
    expect(html).toMatch(/<input[^>]*data-focus="name-input"[^>]*value="Karin"/);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Spara<\/button>/);
  });

  test("while saving nothing can be pressed", () => {
    const html = render({ open: "name", busy: true });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Sparar …<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Avbryt<\/button>/);
  });

  test.each([
    ["missing", "Skriv ditt namn."],
    ["long", "Namnet får vara högst 30 tecken."],
  ] as const)("to correct: %s", (problem, words) => {
    const html = render({ open: "name", nameProblem: problem });
    expect(text(html)).toContain(`|Så ser andra vem som har gjort ett quiz du delar.|${words}|`);
    expect(html).toContain('aria-invalid="true"');
  });

  test("that could not be saved: the error is under the heading and what was typed stays", () => {
    const html = render({ open: "name", name: "Karin H", nameError: texts.unknownError });
    expect(text(html)).toContain("|Namn|Något gick fel. Försök igen.|Ditt namn|");
    expect(html).toContain('value="Karin H"');
  });

  test("changed: a line in the row, read out", () => {
    const html = render({ notice: { row: "name", text: texts.account.name.changed("Karin H") }, details: { ...karin, name: "Karin H" } });
    expect(text(html)).toContain("|Namn|Karin H|Ändra|Nu ser andra dig som Karin H.|Lösenord|");
    expect(html).toMatch(/role="status"[^>]*>(<[^>]*>)?Nu ser andra/);
  });

  test("only one row is open", () => {
    const html = render({ open: "name" });
    expect(html).not.toContain(texts.account.password.current);
    expect(text(html)).toContain("|Ta bort kontot|Alla dina quiz tas också bort.|Ta bort|");
  });
});

describe("the password", () => {
  test("opened: the old one, the way out, the new one with its hint", () => {
    const html = render({ open: "password" });
    expect(text(html)).toContain(
      "|Lösenord|Lösenordet du har nu|Visa|Glömt det? |Logga ut och välj ett nytt|Nytt lösenord|Visa|Minst 8 tecken.|Spara|Avbryt|AI-assistenter|",
    );
    expect(html).toMatch(/autoComplete="current-password"/);
    expect(html).toMatch(/autoComplete="new-password"/);
    // Tells a password manager whose password this is.
    expect(html).toMatch(/<input[^>]*autoComplete="username"[^>]*value="karin@example.com"/);
  });

  test("while saving", () => {
    const html = render({ open: "password", busy: true, current: "hemligt123", next: "nytt-losen-9" });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Sparar …<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Avbryt<\/button>/);
  });

  test("to correct: each problem is under its field", () => {
    const html = render({ open: "password", currentProblem: "Skriv lösenordet du har nu.", nextProblem: true });
    expect(text(html)).toContain("|Lösenordet du har nu|Visa|Skriv lösenordet du har nu.|Glömt det? ");
    expect(text(html)).toContain("|Minst 8 tecken.|Lösenordet måste vara minst 8 tecken.|Spara|");
  });

  test("too many wrong, and not saved, are said under the heading", () => {
    expect(text(render({ open: "password", passwordError: texts.errors["rate-limited"] }))).toContain(
      "|Lösenord|För många försök. Vänta några minuter och försök igen.|Lösenordet du har nu|",
    );
  });

  test("changed: a line in the row", () => {
    const html = render({ notice: { row: "password", text: texts.account.password.changed } });
    expect(text(html)).toContain("|••••••••|Ändra|Nu gäller ditt nya lösenord. Du har loggats ut på alla andra enheter.|AI-assistenter|");
  });
});

describe("deleting", () => {
  const open = (props: Partial<ComponentProps<typeof AccountView>> = {}) => render({ open: "delete", ...props });

  test("opened: what goes, the way to keep it, the name to write, and the button cannot be pressed", () => {
    const html = open();
    expect(text(html)).toContain(
      "|Ta bort kontot|7 quiz försvinner med kontot, och 3 av dem är delade. Det går inte att ångra.|Vill du behålla något? Exportera det först från |Mina quiz|.|Skriv Karin för att ta bort kontot|Ja, ta bort|Avbryt|",
    );
    expect(html).toMatch(/<a[^>]*href="\/quizzes"[^>]*>Mina quiz<\/a>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Ja, ta bort<\/button>/);
  });

  test("when the name is written it can be pressed, also with other capitals and spaces around it", () => {
    expect(open({ typed: "  karin " })).not.toMatch(/<button[^>]*disabled=""[^>]*>Ja, ta bort<\/button>/);
    expect(open({ typed: "Kari" })).toMatch(/<button[^>]*disabled=""[^>]*>Ja, ta bort<\/button>/);
  });

  test("while it is deleted", () => {
    const html = open({ typed: "Karin", busy: true });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Tar bort …<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Avbryt<\/button>/);
  });

  test("one wording for each number of quizzes", () => {
    const line = (quizCount: number, sharedCount: number) => text(open({ details: { ...karin, quizCount, sharedCount } }));
    expect(line(7, 1)).toContain("7 quiz försvinner med kontot, och 1 av dem är delat. Det går inte att ångra.");
    expect(line(7, 7)).toContain("7 quiz försvinner med kontot, och alla är delade. Det går inte att ångra.");
    expect(line(7, 0)).toContain("7 quiz försvinner med kontot. Det går inte att ångra.");
    expect(line(1, 1)).toContain("1 quiz försvinner med kontot, och det är delat. Det går inte att ångra.");
    expect(line(1, 0)).toContain("1 quiz försvinner med kontot. Det går inte att ångra.");
    expect(line(0, 0)).toContain("Du har inga quiz. Det går inte att ångra.|Skriv Karin");
    expect(line(0, 0)).not.toContain("Exportera");
  });

  test("that could not be done: an error, and the row stays open", () => {
    const html = open({ typed: "Karin", removeError: texts.unknownError });
    expect(text(html)).toContain("|Mina quiz|.|Något gick fel. Försök igen.|Skriv Karin för att ta bort kontot|");
  });
});

test.each([
  ["Karin", "Karin", true],
  ["  karin  ", "Karin", true],
  ["KARIN", "Karin", true],
  ["Kari", "Karin", false],
  ["", "Karin", false],
  ["åsa", "Åsa", true],
])("%p written for the name %p matches: %p", (typed, name, matches) => {
  expect(namesMatch(typed, name)).toBe(matches);
});

describe("AI assistants", () => {
  const steps =
    "|Kopiera adressen till Kohaat:|https://kohaat.rmstdope.eu/mcp|Kopiera|" +
    "Lägg till adressen i din AI-assistent. Leta i inställningarna efter connector, app eller MCP-server.|" +
    "Logga in på Kohaat när assistenten ber om det, och tryck på Tillåt.|";
  const open = (props: Partial<ComponentProps<typeof AccountView>> = {}) => render({ open: "assistants", ...props });

  test("closed: how many are connected", () => {
    expect(text(render({ assistants: [chatgpt] }))).toContain("|AI-assistenter|1 anslutning|Visa|");
    expect(text(render({ assistants: [chatgpt, claude] }))).toContain("|AI-assistenter|2 anslutningar|Visa|");
  });

  test("opened with nothing connected: what one can do, and three steps", () => {
    expect(text(open())).toContain(
      "|AI-assistenter|Claude, ChatGPT och andra AI-assistenter kan skapa, ändra, dela och ta bort dina quiz, och läsa dem som andra har delat." +
        steps +
        "Stäng|",
    );
  });

  test("the address copied, and one that could not be", () => {
    expect(text(open({ copied: "yes" }))).toContain("|Kopierad|");
    const failed = open({ copied: "failed" });
    expect(text(failed)).toContain("|Kopiera|Det gick inte att kopiera. Markera adressen och kopiera den själv.|");
    expect(failed).toMatch(/role="alert"[^>]*>(<[^>]*>)?Det gick inte att kopiera/);
  });

  test("opened: one line for each connection", () => {
    expect(text(open({ assistants: [chatgpt, claude] }))).toContain(
      "|AI-assistenter|De här kan läsa och ändra dina quiz, och läsa dem som andra har delat.|" +
        "ChatGPT|Ansluten 26 december 2026. Användes senast i dag.|Koppla från|" +
        "Claude Code|Ansluten 3 november 2026. Användes senast 12 november 2026.|Koppla från|Anslut en till|Stäng|",
    );
  });

  const older = { ...claude, canChange: false };
  const line = "Kan bara läsa. Anslut den igen för att den ska kunna ändra.";

  test("closed with nothing connected: what one is let to do", () => {
    expect(text(render())).toContain("|AI-assistenter|Låt en AI-assistent läsa och ändra dina quiz.|Anslut|");
  });

  test("one connected while it could only read says so beneath its dates", () => {
    expect(text(open({ assistants: [chatgpt, older] }))).toContain(
      "|De här kan läsa och ändra dina quiz, och läsa dem som andra har delat.|ChatGPT|Ansluten 26 december 2026. Användes senast i dag.|Koppla från|" +
        `Claude Code|Ansluten 3 november 2026. Användes senast 12 november 2026.|${line}|Koppla från|`,
    );
  });

  test("when none of them can change anything, the sentence above says only that they read", () => {
    expect(text(open({ assistants: [older] }))).toContain("|De här kan läsa dina quiz och dem som andra har delat.|Claude Code|");
  });

  test("what a disconnected one can no longer do", () => {
    expect(texts.account.assistants.disconnected("ChatGPT", true)).toBe("ChatGPT kan inte längre läsa eller ändra dina quiz.");
    expect(texts.account.assistants.disconnected("Claude Code", false)).toBe("Claude Code kan inte längre läsa dina quiz.");
  });

  test("not used yet, and without a name", () => {
    const unused = { id: 3, name: null, connectedAt: now, lastUsedAt: null, canChange: true };
    expect(text(open({ assistants: [unused] }))).toContain("|Okänd assistent|Ansluten 26 december 2026. Inte använd än.|");
  });

  test("\"Anslut en till\" shows the steps beneath the list", () => {
    expect(text(open({ assistants: [chatgpt], addMore: true }))).toContain("|Koppla från|Anslut en till" + steps + "Stäng|");
  });

  test("while it is disconnected that button cannot be pressed", () => {
    const html = open({ assistants: [chatgpt, claude], cutting: 1, busy: true });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Kopplar från …<\/button>/);
    expect(html).toMatch(/<button[^>]*data-focus="cut-2"[^>]*>Koppla från<\/button>/);
  });

  test("done, also when it was the last one, and not done", () => {
    const done = { row: "assistants" as const, text: texts.account.assistants.disconnected("Claude Code", false) };
    expect(text(open({ assistants: [chatgpt], notice: done }))).toContain("|AI-assistenter|Claude Code kan inte längre läsa dina quiz.|De här kan");
    expect(text(render({ notice: done }))).toContain("|Anslut|Claude Code kan inte längre läsa dina quiz.|");
    expect(text(open({ assistants: [chatgpt], assistantsError: texts.unknownError }))).toContain("|AI-assistenter|Något gick fel. Försök igen.|De här kan");
  });
});
