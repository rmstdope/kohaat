import { describe, expect, test } from "bun:test";
import type { QuizSummary } from "../shared/quiz";
import { arrivalLine, asksFirst, hasChoice, placeRows, sharingLine } from "./quizList";

const quiz = (overrides: Partial<QuizSummary>): QuizSummary => ({
  id: 1,
  title: "Julquiz",
  description: "",
  questionCount: 10,
  ownerName: "Olle",
  canEdit: false,
  updatedAt: "",
  shared: true,
  own: false,
  ...overrides,
});
const row = (overrides: Partial<QuizSummary>) => placeRows(undefined, [quiz(overrides)])[0]!;

const mine = { own: true, canEdit: true, ownerName: "Maja" };
const adminOnOlle = { canEdit: true };
const ownerless = { canEdit: true, ownerName: null };

describe("groups", () => {
  test("own quizzes, others' shared ones and, for the admin, others' private ones", () => {
    expect(row({ ...mine, shared: false }).group).toBe("mine");
    expect(row({}).group).toBe("others");
    expect(row({ ...adminOnOlle, shared: false }).group).toBe("private");
    expect(row({ ...ownerless, shared: false }).group).toBe("private");
    expect(row(ownerless).group).toBe("others");
  });

  test("a row stays where it is until the page is opened again", () => {
    const before = placeRows(undefined, [quiz(adminOnOlle)]);
    const after = placeRows(before, [quiz({ ...adminOnOlle, shared: false }), quiz({ id: 2, ...mine })]);
    expect(after.map((r) => [r.id, r.group, r.shared])).toEqual([
      [1, "others", false],
      [2, "mine", true],
    ]);
  });

  test("a change under way is not undone by reading the list again", () => {
    const before = placeRows(undefined, [quiz(mine)]).map((r) => ({ ...r, shared: false, pending: true }));
    expect(placeRows(before, [quiz(mine)])[0]).toMatchObject({ shared: false, pending: true });
  });
});

describe("the choice", () => {
  test("is on own quizzes and, for the admin, on shared and ownerless ones", () => {
    expect(hasChoice(row({ ...mine, shared: false }))).toBe(true);
    expect(hasChoice(row({}))).toBe(false);
    expect(hasChoice(row(adminOnOlle))).toBe(true);
    expect(hasChoice(row({ ...adminOnOlle, shared: false }))).toBe(false);
    expect(hasChoice(row({ ...ownerless, shared: false }))).toBe(true);
    expect(hasChoice({ ...row(adminOnOlle), shared: false, pending: true })).toBe(true);
  });

  test("asks first only before the admin stops another creator's sharing", () => {
    expect(asksFirst(row(adminOnOlle), false)).toBe(true);
    expect(asksFirst(row(adminOnOlle), true)).toBe(false);
    expect(asksFirst(row(mine), false)).toBe(false);
    expect(asksFirst(row(ownerless), false)).toBe(false);
  });
});

describe("the line in the row", () => {
  test("says who sees the quiz now", () => {
    expect(sharingLine(row(mine), true, false)).toBe("Nu kan alla som skapar quiz se, spela och exportera Julquiz.");
    expect(sharingLine(row(mine), false, false)).toBe("Nu är det bara du och administratören som ser Julquiz.");
    expect(sharingLine(row(mine), false, true)).toBe("Nu är det bara du som ser Julquiz.");
    expect(sharingLine(row(ownerless), false, true)).toBe("Nu är det bara du som ser Julquiz.");
    expect(sharingLine(row(adminOnOlle), false, true)).toBe("Nu är det bara Olle och administratören som ser Julquiz.");
  });
});

test("the line for where somebody arrived from", () => {
  const line = (query: string) => arrivalLine(new URLSearchParams(query), "Eva");
  expect(line("welcome")).toBe("Välkommen, Eva! Nu har du ett konto.");
  expect(line("had-account")).toBe("Du hade redan ett konto, Eva. Nu är du inloggad, och lösenordet du valde gäller.");
  expect(line("new-password")).toBe("Nu gäller ditt nya lösenord. Du har loggats ut på alla andra enheter.");
  expect(line("new-password=disconnected")).toBe(
    "Nu gäller ditt nya lösenord. Du har loggats ut på alla andra enheter, och dina AI-assistenter har kopplats från.",
  );
  expect(line("")).toBeUndefined();
});
