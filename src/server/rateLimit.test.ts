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

test("exceeded reports a used-up key without counting", () => {
  const limiter = new RateLimiter(2, 1000);
  expect(limiter.exceeded("a", 0)).toBe(false);
  limiter.attempt("a", 0);
  expect(limiter.exceeded("a", 1)).toBe(false);
  limiter.attempt("a", 2);
  expect(limiter.exceeded("a", 3)).toBe(true);
  expect(limiter.exceeded("a", 3)).toBe(true);
  expect(limiter.exceeded("a", 1000)).toBe(false);
});

test("reset forgives a key", () => {
  const limiter = new RateLimiter(1, 1000);
  expect(limiter.attempt("a", 0)).toBe(true);
  expect(limiter.attempt("a", 1)).toBe(false);
  limiter.reset("a");
  expect(limiter.attempt("a", 2)).toBe(true);
});
