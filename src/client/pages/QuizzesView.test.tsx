import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { QuizSummary } from "../../shared/quiz";
import { placeRows } from "../quizList";
import { QuizzesView, type QuizzesViewProps } from "./QuizzesView";

const quiz = (id: number, title: string, overrides: Partial<QuizSummary> = {}): QuizSummary => ({
  id,
  title,
  description: "",
  questionCount: 12,
  ownerName: "Olle",
  canEdit: false,
  updatedAt: "",
  shared: true,
  own: false,
  ...overrides,
});
const mine = (id: number, title: string, overrides: Partial<QuizSummary> = {}) =>
  quiz(id, title, { own: true, canEdit: true, ownerName: "Maja", shared: false, ...overrides });

const nothing = () => {};
function render(quizzes: QuizSummary[] | undefined, props: Partial<QuizzesViewProps> = {}) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <QuizzesView
        rows={quizzes && placeRows(undefined, quizzes)}
        onImport={nothing}
        onStart={nothing}
        onExport={nothing}
        onChoose={nothing}
        onStopSharing={nothing}
        onKeepSharing={nothing}
        onAskDelete={nothing}
        onDelete={nothing}
        onCancelDelete={nothing}
        {...props}
      />
    </MemoryRouter>,
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const rowOf = (html: string, id: number) => new RegExp(`<li[^>]*data-quiz="${id}".*?</li>`).exec(html)![0];
const chosen = (html: string) => [...html.matchAll(/<input[^>]*checked[^>]*>/g)].map(([input]) => /value="([^"]*)"/.exec(input)![1]);
const inOrder = (html: string, words: string[]) => {
  const positions = words.map((word) => html.indexOf(word));
  expect(positions).not.toContain(-1);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
};

test("own quizzes and others' shared ones are two groups", () => {
  const html = render([quiz(1, "Huvudstäder"), mine(2, "Djur i Norden")]);
  inOrder(html, ["Mina quiz", "Importera", "Nytt quiz", "Djur i Norden", "Delade av andra", "Huvudstäder"]);
  expect(html).not.toContain("Andras privata quiz");

  const own = rowOf(html, 2);
  inOrder(own, ["Djur i Norden", "12 frågor", "Privat", "Delat", "Starta", "Redigera", "Exportera", "Ta bort"]);
  expect(own).not.toContain("av Maja");
  expect(chosen(own)).toEqual(["private"]);

  const other = rowOf(html, 1);
  expect(text(other)).toContain("|12 frågor · av Olle|");
  inOrder(other, ["Starta", "Visa", "Exportera"]);
  expect(other).not.toContain("radiogroup");
  expect(other).not.toContain("Ta bort");
});

test("the description stands under the number of questions, and a quiz without questions cannot start", () => {
  const html = rowOf(render([mine(1, "Tomt", { questionCount: 0, description: "Kommer snart", shared: true })]), 1);
  inOrder(html, ["0 frågor", "Kommer snart"]);
  expect(chosen(html)).toEqual(["shared"]);
  expect(/<button[^>]*disabled[^>]*>Starta/.test(html)).toBe(true);
});

test("the admin sees others' private quizzes in a last group", () => {
  const html = render([quiz(1, "Huvudstäder", { canEdit: true }), quiz(2, "Klass 4B", { canEdit: true, shared: false, ownerName: "Sara" })]);
  inOrder(html, ["Mina quiz", "Delade av andra", "Huvudstäder", "Andras privata quiz", "Klass 4B"]);
  expect(chosen(rowOf(html, 1))).toEqual(["shared"]);
  expect(rowOf(html, 1)).toContain("Ta bort");
  expect(rowOf(html, 2)).not.toContain("radiogroup");
  inOrder(rowOf(html, 2), ["av Sara", "Starta", "Redigera", "Exportera", "Ta bort"]);
});

test("each empty group says so under its own heading", () => {
  inOrder(render([]), ["Mina quiz", "Du har inga quiz än. Skapa det första!", "Delade av andra", "Ingen har delat något quiz än."]);
});

test("while loading there is no second heading", () => {
  const html = render(undefined);
  inOrder(html, ["Mina quiz", "Laddar …"]);
  expect(html).not.toContain("Delade av andra");
});

test("when the list cannot be read there is only the error", () => {
  const html = render(undefined, { error: "Något gick fel. Försök igen." });
  inOrder(html, ["Mina quiz", "Något gick fel. Försök igen."]);
  expect(html).not.toContain("Laddar");
  expect(html).not.toContain("Delade av andra");
});

test("the line stands between the title and the actions of its row only", () => {
  const html = render([mine(1, "Julquiz"), mine(2, "Djur")], { line: { quizId: 1, kind: "sharing", text: "Raden" } });
  inOrder(rowOf(html, 1), ["Julquiz", "Delat", "Raden", "Starta"]);
  expect(rowOf(html, 2)).not.toContain("Raden");
  // The place it is announced in is there before there is anything to say.
  expect(rowOf(html, 2)).toContain('role="status"');
});

test("a change under way cannot be pressed again", () => {
  const rows = placeRows(undefined, [mine(1, "Julquiz")]).map((row) => ({ ...row, shared: true, pending: true }));
  const html = render([], { rows });
  expect(chosen(html)).toEqual(["shared"]);
  expect(html.match(/aria-disabled="true"/g)).toHaveLength(2);
});

test("the question before sharing is stopped keeps the choice at Delat", () => {
  const html = rowOf(render([quiz(1, "Huvudstäder", { canEdit: true })], { asking: 1 }), 1);
  inOrder(html, ["Sluta dela Huvudstäder? Bara Olle kan dela det igen.", "Ja, sluta dela", "Avbryt", "Starta"]);
  expect(chosen(html)).toEqual(["shared"]);
});

test("a new account is welcomed above the heading", () => {
  inOrder(render([], { welcome: "Välkommen, Karin! Nu har du ett konto." }), ["Välkommen, Karin!", "Mina quiz"]);
  expect(render([])).not.toContain("Välkommen");
});

// "grow" has no width of its own, so a title that may break anywhere would squeeze the question beside its buttons.
test("the delete question keeps a width of its own and wraps a long title", () => {
  const html = render([mine(1, "Julquiz")], { deleting: 1 });
  expect(rowOf(html, 1)).toContain('<span class="quiz-title">Ta bort quizet Julquiz?');
});
