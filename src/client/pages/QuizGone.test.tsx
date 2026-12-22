import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QuizGone } from "./QuizGone";

test("a quiz that cannot be seen leaves the way back and one sentence, not saying whether it exists", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <QuizGone />
    </MemoryRouter>,
  );
  expect(html).toContain('href="/quizzes"');
  expect(html).toContain("← Tillbaka till alla quiz");
  expect(html).toContain("Quizet finns inte längre, eller så har den som skapade det slutat dela det.");
});
