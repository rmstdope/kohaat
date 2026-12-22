import { describe, expect, test } from "bun:test";
import { normalizeEmail, signupProblems } from "./signup";

const fine = { name: "Karin", email: "karin.holm@example.com", password: "12345678" };

describe("signing up", () => {
  test("nothing is wrong with a name, an address and eight characters", () => {
    expect(signupProblems(fine)).toEqual({});
  });

  test("each field says what is wrong with it", () => {
    expect(signupProblems({ name: "  ", email: "karin.holm@", password: "123" })).toEqual({
      name: "missing",
      email: "invalid",
      password: "short",
    });
  });

  test("a name is at most 30 characters, counted as a person would", () => {
    expect(signupProblems({ ...fine, name: ` ${"å".repeat(30)} ` })).toEqual({});
    expect(signupProblems({ ...fine, name: "🙂".repeat(30) })).toEqual({});
    expect(signupProblems({ ...fine, name: "a".repeat(31) })).toEqual({ name: "long" });
  });

  test.each(["a@b.se,c@d.se", "x,victim@example.com", "<a@b.se>", '"a"@b.se', "a b@c.se", "a@b", "@b.se", `${"a".repeat(250)}@b.se`])(
    "%p is not one address",
    (email) => {
      expect(signupProblems({ ...fine, email })).toEqual({ email: "invalid" });
    },
  );

  test("an address is compared without case or surrounding space", () => {
    expect(normalizeEmail("  Karin.Holm@Example.COM ")).toBe("karin.holm@example.com");
  });
});
