import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { StartChoices } from "../gameSettings";
import { texts } from "../texts";
import { StartGameView, type StartGameViewProps } from "./StartGamePage";

const choices: StartChoices = {
  theme: "classic",
  shuffleAnswers: false,
  shuffleQuestions: false,
  someQuestions: false,
  questionNumber: undefined,
  answerSeconds: null,
  readingSeconds: 4,
  speedCounts: true,
  showScoreboard: true,
  advanceSeconds: null,
};
const ready = (title: string, questionCount: number) => ({ name: "ready" as const, title, questionCount });

function render(props: Partial<StartGameViewProps>) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <StartGameView quiz={ready("Midsommarquiz", 12)} choices={choices} opening={false} onChange={() => {}} onOpen={() => {}} {...props} />
    </MemoryRouter>,
  );
}

/** The values of the chosen radio buttons, in page order. */
const chosen = (html: string) =>
  [...html.matchAll(/<input[^>]*>/g)].filter(([input]) => input.includes("checked")).map(([input]) => /value="([^"]*)"/.exec(input)![1]);

const openButton = (html: string) => /<button[^>]*class="open-game"[^>]*>[^<]*<\/button>/.exec(html)?.[0];
const stepButton = (html: string, label: string) => new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`).exec(html)?.[0];
const some = (questionNumber: number): StartChoices => ({ ...choices, someQuestions: true, questionNumber });

test("shows the quiz, the theme, the questions box in its order and the button", () => {
  const html = render({});
  expect(html).toContain("← Tillbaka till alla quiz");
  expect(html).toContain("Midsommarquiz · 12 frågor");
  for (const text of ["Starta spel", "Tema", "Klassiskt", "Neon", "Vilken stad?", "Kiruna", "Visby", "På", "Av", "Alla", "Några"]) {
    expect(html).toContain(text);
  }
  const inOrder = [
    "Frågorna",
    "Blanda frågorna",
    "Frågorna kommer i slumpad ordning.",
    "Blanda svaren",
    "Varje fråga får en ny svarsordning, samma på alla skärmar.",
    "Antal frågor",
    "Några blir ett slumpat urval, nytt för varje spel.",
    "Svarstid",
    "Så länge man kan svara på varje fråga.",
    "Som i quizet",
    ">10 s<",
    ">20 s<",
    ">30 s<",
    ">60 s<",
    "Lästid",
    "Så länge frågan visas ensam innan svaren kommer.",
    ">2 s<",
    ">4 s<",
    ">6 s<",
    "Poäng och tempo",
    "Snabba svar ger fler poäng",
    "Av: varje rätt svar ger 1000 poäng.",
    "Visa ställningen mellan frågorna",
    "Av: ställningen sparas till slutet.",
    "Gå vidare automatiskt",
    "Så länge svaret och ställningen visas innan spelet fortsätter.",
    ">5 s<",
    "Öppna spelet",
  ];
  const positions = inOrder.map((text) => html.indexOf(text));
  expect(positions).not.toContain(-1);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  expect(openButton(html)).not.toContain("disabled");
});

test("a creator who has never chosen sees today's way of playing", () => {
  const html = render({});
  expect(chosen(html)).toEqual(["classic", "off", "off", "all", "quiz", "4", "on", "on", "off"]);
  expect(html).not.toContain("av 12 frågor");
});

test("fills in the given choices", () => {
  const html = render({
    choices: { theme: "neon", shuffleAnswers: true, shuffleQuestions: true, someQuestions: true, questionNumber: 8, answerSeconds: 60, readingSeconds: 10, speedCounts: false, showScoreboard: false, advanceSeconds: 5 },
  });
  expect(chosen(html)).toEqual(["neon", "on", "on", "some", "60", "10", "off", "off", "5"]);
  expect(html).toContain(">8</output>");
  expect(html).toContain("av 12 frågor");
});

test("the number can be changed within one and one fewer than the quiz has", () => {
  const between = render({ choices: some(5) });
  expect(stepButton(between, "Färre")).toContain('aria-disabled="false"');
  expect(stepButton(between, "Fler")).toContain('aria-disabled="false"');
  expect(stepButton(render({ choices: some(1) }), "Färre")).toContain('aria-disabled="true"');
  expect(stepButton(render({ choices: some(11) }), "Fler")).toContain('aria-disabled="true"');
});

test("a quiz too short for the remembered number has all of them chosen", () => {
  const html = render({ choices: some(10), quiz: ready("Kort", 8) });
  expect(chosen(html)).toContain("all");
  expect(html).not.toContain("av 8 frågor");
});

test("one question is singular and some cannot be chosen", () => {
  const html = render({ quiz: ready("Kort", 1) });
  expect(html).toContain("Kort · 1 fråga<");
  expect(/<input[^>]*value="some"[^>]*>/.exec(html)![0]).toContain("disabled");
});

test("while loading there is only the way back", () => {
  const html = render({ quiz: { name: "loading" } });
  expect(html).toContain("← Tillbaka till alla quiz");
  expect(html).toContain("Laddar …");
  expect(html).not.toContain("<input");
  expect(openButton(html)).toBeUndefined();
});

test("while opening the button cannot be pressed again", () => {
  const html = render({ opening: true });
  expect(openButton(html)).toContain("Öppnar …");
  expect(openButton(html)).toContain("disabled");
});

test("a failed open keeps the choices and says so in the strip with the button", () => {
  const html = render({ error: "Något gick fel. Försök igen.", choices: { ...choices, theme: "neon" } });
  const strip = html.slice(html.indexOf('class="open-strip"'));
  expect(strip).toContain("Något gick fel. Försök igen.");
  expect(strip.indexOf("Något gick fel.")).toBeLessThan(strip.indexOf("Öppna spelet"));
  expect(chosen(html)).toContain("neon");
  expect(openButton(html)).not.toContain("disabled");
});

test("a quiz that is gone or cannot be loaded shows a message and no settings", () => {
  for (const message of [texts.quizzes.gone, "Något gick fel. Försök igen."]) {
    const html = render({ quiz: { name: "unavailable", message } });
    expect(html).toContain("← Tillbaka till alla quiz");
    expect(html).toContain(message);
    expect(html).not.toContain("<input");
    expect(openButton(html)).toBeUndefined();
  }
});

test("a quiz with no questions cannot be opened", () => {
  const html = render({ quiz: ready("Tomt", 0) });
  expect(html).toContain("Quizet har inga frågor än.");
  expect(openButton(html)).toContain("disabled");
});
