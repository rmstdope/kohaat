import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { HostView, QuestionView, Standing } from "../../shared/views";
import { HostPhase } from "./HostPage";

const question: QuestionView = { index: 2, count: 12, text: "Vilken stad?", timeLimitSeconds: 20 };
const reveal: Extract<HostView, { phase: "reveal" }> = {
  phase: "reveal",
  question,
  answers: ["Kiruna", "Lund"],
  correctIndex: 1,
  distribution: [1, 2],
  next: "scoreboard",
};
const line = (rank: number, score: number, ...names: string[]): Standing => ({
  rank,
  score,
  players: names.map((nickname) => ({ playerId: nickname, nickname })),
});

const render = (view: HostView, connected = true) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <HostPhase pin="123456" view={view} send={() => {}} connected={connected} />
    </MemoryRouter>,
  );

/** The buttons' words, in Tab order. */
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(([, words]) => words);

/** The markup without what only says where a line may break. */
const words = (html: string) => html.replace(/<span class="unbroken">([^<]*)<\/span>/g, "$1").replaceAll("<!-- -->", "");

test("a screen that waits for the creator has only the button to go on", () => {
  const html = render(reveal);
  expect(buttons(html)).toEqual(["Visa ställningen"]);
  expect(html).not.toContain("countdown-bar");
});

test("a screen that waits shows the bar, then Pausa before the focused button to go on", () => {
  const waiting: HostView[] = [{ ...reveal, waitSeconds: 5 }, { phase: "scoreboard", question, standings: [], waitSeconds: 5 }];
  for (const view of waiting) {
    const html = render(view);
    expect(buttons(html)).toEqual(["Pausa", view.phase === "reveal" ? "Visa ställningen" : "Nästa fråga"]);
    expect(html.indexOf("countdown-bar")).toBeGreaterThan(-1);
    expect(html.indexOf("countdown-bar")).toBeLessThan(html.indexOf("Pausa"));
    expect(/<button[^>]*autofocus[^>]*>([^<]*)</.exec(html)![1]).not.toBe("Pausa");
  }
});

test("without the connection there is no bar", () => {
  const html = render({ ...reveal, waitSeconds: 5 }, false);
  expect(html).not.toContain("countdown-bar");
  expect(buttons(html)).toEqual(["Pausa", "Visa ställningen"]);
});

test("the button says where it leads", () => {
  expect(buttons(render({ ...reveal, next: "question" }))).toEqual(["Nästa fråga"]);
  expect(buttons(render({ ...reveal, next: "podium" }))).toEqual(["Visa vinnarna"]);
});

test("a shared place is one line with everyone named and the points once", () => {
  const standings = [line(1, 3000, "Elsa", "Olle"), line(3, 2000, "Farmor")];
  const scoreboard = render({ phase: "scoreboard", question, standings });
  expect(scoreboard.match(/<li/g)).toHaveLength(2);
  expect(words(scoreboard)).toContain("<strong>Elsa, Olle</strong><span>3000</span>");
  const podium = render({ phase: "podium", quizTitle: "Midsommar", standings, playerCount: 3 });
  expect(podium.match(/<li/g)).toHaveLength(2);
  expect(words(podium)).toContain("<strong>Elsa, Olle</strong><span>3000 poäng</span>");
  expect(podium).toContain('class="place-3"');
});

test("a comma is held to the name before it, so no line can start with one", () => {
  const standings = [line(1, 3000, "Elsa", "Kusin Vera", "Bo 🇸🇪", "Olle")];
  for (const view of [
    { phase: "scoreboard", question, standings },
    { phase: "podium", quizTitle: "Midsommar", standings, playerCount: 4 },
  ] satisfies HostView[]) {
    const html = render(view);
    expect([...html.matchAll(/<span class="unbroken">([^<]*)<\/span>/g)].map(([, held]) => held)).toEqual(["a,", "a,", "🇸🇪,"]);
    expect(words(html)).toContain("<strong>Elsa, Kusin Vera, Bo 🇸🇪, Olle</strong>");
  }
});

// Firefox before 125 is within what the build targets, and every page loads this module.
test("a browser without Intl.Segmenter loads the page and holds the commas", async () => {
  const segmenter = Intl.Segmenter;
  Reflect.deleteProperty(Intl, "Segmenter");
  try {
    // A query makes this a fresh copy of the module, loaded without the segmenter.
    const fresh: string = "./HostPage.tsx?without-segmenter";
    const page: typeof import("./HostPage") = await import(fresh);
    const view: HostView = { phase: "scoreboard", question, standings: [line(1, 3000, "Elsa", "Olle")] };
    const html = renderToStaticMarkup(<page.HostPhase pin="123456" view={view} send={() => {}} connected />);
    expect(html).toContain('<span class="unbroken">a,</span>');
  } finally {
    Reflect.set(Intl, "Segmenter", segmenter);
  }
});
