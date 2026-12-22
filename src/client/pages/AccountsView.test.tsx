import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { AccountSummary } from "../../shared/api";
import { texts } from "../texts";
import { AccountsView, type AccountsViewProps } from "./AccountsView";

const account = (id: number, fullName: string, overrides: Partial<AccountSummary> = {}): AccountSummary => ({
  id,
  name: fullName.split(" ")[0]!,
  fullName,
  email: `${id}@example.com`,
  isAdmin: false,
  quizCount: 0,
  sharedCount: 0,
  ...overrides,
});
const sam = account(1, "Sam Berg", { isAdmin: true, quizCount: 12, sharedCount: 5 });
const eva = account(2, "Eva Lind", { quizCount: 7, sharedCount: 3 });

const nothing = () => {};
const render = (props: Partial<AccountsViewProps> = {}) =>
  renderToStaticMarkup(
    <AccountsView accounts={[sam, eva]} me={1} onAsk={nothing} onDelete={nothing} onCancel={nothing} {...props} />,
  );
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const rowOf = (html: string, id: number) => new RegExp(`<li[^>]*data-account="${id}".*?</li>`).exec(html)![0];

test("each row has the full name, the address and the quizzes; the admin's has no Ta bort", () => {
  const html = render();
  expect(text(rowOf(html, 1))).toBe("|Sam Berg|Administratör|(du)|1@example.com|12 quiz, 5 delade|");
  expect(text(rowOf(html, 2))).toBe("|Eva Lind|2@example.com|7 quiz, 3 delade|Ta bort|");
  expect(html).not.toContain(texts.admin.alone);
});

test.each([
  [7, 3, "7 quiz, 3 delade"],
  [7, 1, "7 quiz, 1 delat"],
  [4, 0, "4 quiz"],
  [1, 1, "1 quiz, delat"],
  [1, 0, "1 quiz"],
  [0, 0, "Inga quiz"],
])("%i quizzes of which %i shared reads %p", (quizzes, shared, words) => {
  expect(texts.admin.count(quizzes, shared)).toBe(words);
});

const END = "Det går inte att ångra. Eva kan logga in igen och får då ett nytt, tomt konto.";

test.each([
  [7, 3, "7 quiz försvinner med kontot, och 3 av dem är delade."],
  [7, 1, "7 quiz försvinner med kontot, och 1 av dem är delat."],
  [7, 7, "7 quiz försvinner med kontot, och alla är delade."],
  [1, 1, "1 quiz försvinner med kontot, och det är delat."],
  [4, 0, "4 quiz försvinner med kontot."],
  [1, 0, "1 quiz försvinner med kontot."],
  [0, 0, "Kontot har inga quiz."],
])("the question about %i quizzes of which %i shared", (quizCount, sharedCount, middle) => {
  const html = render({ accounts: [sam, { ...eva, quizCount, sharedCount }], asking: 2 });
  expect(rowOf(html, 2)).toContain(`Ta bort Eva Lind? ${middle} ${END}`);
});

describe("the states", () => {
  test("a question is open in one row only, and says when it could not delete", () => {
    const other = account(3, "Olle Ek");
    const html = render({ accounts: [sam, eva, other], asking: 2 });
    expect(text(rowOf(html, 2))).toContain("|Ja, ta bort|Avbryt|");
    expect(rowOf(html, 3)).not.toContain("Ja, ta bort");
    expect(html).not.toContain(texts.unknownError);
    expect(rowOf(render({ asking: 2, failed: true }), 2)).toContain(texts.unknownError);
  });

  test("a deleted account is said under the heading", () => {
    expect(text(render({ notice: "Kontot Eva Lind har tagits bort." }))).toContain("|Konton|Kontot Eva Lind har tagits bort.|");
  });

  test("only the administrator", () => {
    expect(render({ accounts: [sam] })).toContain("Ingen annan har något konto än.");
  });

  test("loading, and a list that could not be read, show nothing else under the heading", () => {
    expect(text(render({ accounts: undefined }))).toBe("|Konton|Laddar …|");
    expect(text(render({ accounts: undefined, error: texts.unknownError }))).toBe("|Konton|Något gick fel. Försök igen.|");
  });
});
