import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { GameSettings } from "../../shared/protocol";
import { StartGameView, type StartGameViewProps } from "./StartGamePage";

const settings: GameSettings = { theme: "classic", shuffleAnswers: false };
const ready = (title: string, questionCount: number) => ({ name: "ready" as const, title, questionCount });

function render(props: Partial<StartGameViewProps>) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <StartGameView quiz={ready("Midsommarquiz", 12)} settings={settings} opening={false} onChange={() => {}} onOpen={() => {}} {...props} />
    </MemoryRouter>,
  );
}

/** The values of the chosen radio buttons, in page order. */
const chosen = (html: string) =>
  [...html.matchAll(/<input[^>]*>/g)].filter(([input]) => input.includes("checked")).map(([input]) => /value="([^"]*)"/.exec(input)![1]);

const button = (html: string) => /<button[^>]*>[^<]*<\/button>/.exec(html)?.[0];

test("shows the quiz, both settings and the button", () => {
  const html = render({});
  expect(html).toContain("← Tillbaka till alla quiz");
  expect(html).toContain("Starta spel");
  expect(html).toContain("Midsommarquiz · 12 frågor");
  for (const text of ["Tema", "Klassiskt", "Neon", "Blanda svaren", "På", "Av", "Vilken stad?", "Kiruna", "Visby"]) {
    expect(html).toContain(text);
  }
  expect(html).toContain("Varje fråga får en ny svarsordning, samma på alla skärmar.");
  expect(chosen(html)).toEqual(["classic", "off"]);
  expect(button(html)).toContain("Öppna spelet");
  expect(button(html)).not.toContain("disabled");
});

test("fills in the given settings", () => {
  expect(chosen(render({ settings: { theme: "neon", shuffleAnswers: true } }))).toEqual(["neon", "on"]);
});

test("one question is singular", () => {
  expect(render({ quiz: ready("Kort", 1) })).toContain("Kort · 1 fråga<");
});

test("while loading there is only the way back", () => {
  const html = render({ quiz: { name: "loading" } });
  expect(html).toContain("← Tillbaka till alla quiz");
  expect(html).toContain("Laddar …");
  expect(html).not.toContain("<input");
  expect(button(html)).toBeUndefined();
});

test("while opening the button cannot be pressed again", () => {
  const html = render({ opening: true });
  expect(button(html)).toContain("Öppnar …");
  expect(button(html)).toContain("disabled");
});

test("a failed open keeps the choices and the button", () => {
  const html = render({ error: "Något gick fel. Försök igen.", settings: { theme: "neon", shuffleAnswers: false } });
  expect(html.indexOf("Något gick fel. Försök igen.")).toBeLessThan(html.indexOf("Öppna spelet"));
  expect(chosen(html)).toEqual(["neon", "off"]);
  expect(button(html)).not.toContain("disabled");
});

test("a quiz that is gone or cannot be loaded shows a message and no settings", () => {
  for (const message of ["Quizet finns inte längre.", "Något gick fel. Försök igen."]) {
    const html = render({ quiz: { name: "unavailable", message } });
    expect(html).toContain("← Tillbaka till alla quiz");
    expect(html).toContain(message);
    expect(html).not.toContain("<input");
    expect(button(html)).toBeUndefined();
  }
});

test("a quiz with no questions cannot be opened", () => {
  const html = render({ quiz: ready("Tomt", 0) });
  expect(html).toContain("Quizet har inga frågor än.");
  expect(button(html)).toContain("disabled");
});
