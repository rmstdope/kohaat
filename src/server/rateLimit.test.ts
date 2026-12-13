import { expect, test } from "bun:test";
import { RateLimiter } from "./rateLimit";

test("allows the limit per window and key, then refuses until the window ends", () => {
  const limiter = new RateLimiter(2, 1000);
  expect(limiter.attempt("a", 0)).toBe(true);
  expect(limiter.attempt("a", 500)).toBe(true);
  expect(limiter.attempt("a", 900)).toBe(false);
  expect(limiter.attempt("b", 900)).toBe(true);
  expect(limiter.attempt("a", 1000)).toBe(true);
});

test("reset forgives a key", () => {
  const limiter = new RateLimiter(1, 1000);
  expect(limiter.attempt("a", 0)).toBe(true);
  expect(limiter.attempt("a", 1)).toBe(false);
  limiter.reset("a");
  expect(limiter.attempt("a", 2)).toBe(true);
});
