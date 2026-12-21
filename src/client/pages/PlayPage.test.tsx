import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { PlayerView } from "../../shared/views";
import { PlayerPhase } from "./PlayPage";

const base = { nickname: "Anna", score: 1000, playerCount: 8 };
const reveal: Extract<PlayerView, { phase: "reveal" }> = {
  ...base,
  phase: "reveal",
  question: { index: 0, count: 2, text: "Vilken stad?", timeLimitSeconds: 20 },
  answers: ["Kiruna", "Lund"],
  correctIndex: 1,
  chosenIndex: 1,
  correct: true,
  pointsEarned: 1000,
};

const render = (view: PlayerView) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <PlayerPhase view={view} onAnswer={() => {}} />
    </MemoryRouter>,
  );

test("a shared place says so wherever the place is shown", () => {
  const views: PlayerView[] = [
    { ...reveal, rank: 1, shared: true },
    { ...base, phase: "scoreboard", rank: 1, shared: true },
    { ...base, phase: "podium", rank: 1, shared: true },
  ];
  for (const view of views) expect(render(view)).toContain("Delad plats 1 av 8");
});

test("a place held alone reads as before", () => {
  const html = render({ ...base, phase: "scoreboard", rank: 3, shared: false });
  expect(html).toContain("Plats 3 av 8");
  expect(html).not.toContain("Delad");
});

test("without a scoreboard the answer shows the points and no place", () => {
  const html = render(reveal);
  expect(html).toContain("+1000 poäng");
  expect(html.toLowerCase()).not.toContain("plats");
});
