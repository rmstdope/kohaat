import { expect, test } from "bun:test";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { forgetConnect, readConnect, saveConnect } from "../connectDraft";
import { texts } from "../texts";
import { ConnectFailed, ConnectView } from "./ConnectPage";

const nothing = () => {};
const render = (props: Partial<ComponentProps<typeof ConnectView>> = {}) =>
  renderToStaticMarkup(
    <ConnectView
      name="ChatGPT"
      destination="chatgpt.com"
      account={{ name: "Karin", email: "karin@example.com" }}
      onAllow={nothing}
      onDeny={nothing}
      onSwitch={nothing}
      {...props}
    />,
  );
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

test("the page that asks: what the assistant can and cannot do, where one goes back, and who one is", () => {
  expect(text(render())).toBe(
    "|Kohaat|Låt ChatGPT läsa och ändra dina quiz?|ChatGPT kan:|✓|läsa dina quiz, med frågor och rätta svar|✓|läsa quiz som andra har delat|" +
      "✓|skapa, ändra och ta bort dina quiz|✓|dela dina quiz med andra, och sluta dela dem|" +
      "ChatGPT kan inte:|✕|ändra quiz som andra har gjort|✕|starta spel eller ändra ditt konto|" +
      "Du skickas tillbaka till |chatgpt.com|. Tillåt bara om det var du som började ansluta därifrån.|" +
      "Du är inloggad som Karin (karin@example.com). |Byt konto|Tillåt|Avbryt|Du kan koppla från när du vill, i Mitt konto.|",
  );
  expect(render()).toMatch(/<button[^>]*autofocus=""[^>]*>Tillåt<\/button>/i);
});

test("a program on this computer, and one without a name", () => {
  const html = render({ destination: null, name: null });
  expect(text(html)).toContain("|Låt Okänd assistent läsa och ändra dina quiz?|");
  expect(text(html)).toContain("|Du skickas tillbaka till |ett program på den här datorn|. Tillåt bara");
});

test("while it is allowed nothing can be pressed", () => {
  const html = render({ busy: "allow" });
  expect(html.match(/<button[^>]*disabled=""/g)).toHaveLength(3);
  expect(text(html)).toContain("|Tillåter …|Avbryt|");
});

test("that could not be saved is said under the heading", () => {
  expect(text(render({ error: texts.unknownError }))).toContain("|Låt ChatGPT läsa och ändra dina quiz?|Något gick fel. Försök igen.|ChatGPT kan:|");
});

test.each([
  ["late", "Det tog för lång tid. Börja om från din AI-assistent."],
  ["link", "Något är fel med länken hit. Börja om från din AI-assistent."],
] as const)("could not connect: %s", (why, words) => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <ConnectFailed why={why} />
    </MemoryRouter>,
  );
  expect(text(html)).toBe(`|Kohaat|Det gick inte att ansluta|${words}|Till startsidan|`);
  expect(html).toContain('href="/"');
});

test("where a login is on the way to is remembered for an hour in this tab", () => {
  const kept = new Map<string, string>();
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
  saveConnect({ ticket: "a.b", name: "ChatGPT" }, 1000, storage);
  expect(readConnect(1000, storage)).toEqual({ ticket: "a.b", name: "ChatGPT" });
  expect(readConnect(1000 + 60 * 60 * 1000, storage)).toBeUndefined();
  forgetConnect(storage);
  expect(readConnect(1000, storage)).toBeUndefined();
});
