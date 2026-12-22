import { expect, test } from "bun:test";
import { SendLimit } from "./sendLimit";

test("an address keeps its count when there are very many to remember", () => {
  const limit = new SendLimit();
  // Enough live addresses and places that every new one is over the size where old ones are dropped.
  for (let i = 0; i < 6000; i++) limit.book(`${i}@example.com`, `place-${i}`, 1000);
  expect(limit.book("ny@example.com", "ny-plats", 1000)).toBeObject();
  expect(limit.book("ny@example.com", "ny-plats", 1001)).toBe("too-soon");
});
