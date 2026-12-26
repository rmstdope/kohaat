import { describe, expect, test } from "bun:test";
import { needsOwnLine } from "./topbarName";

describe("whether the name in the bar is to have a line of its own", () => {
  const brand = { offsetTop: 16, offsetHeight: 28 };
  const beside = { offsetTop: 18 };
  const beneath = { offsetTop: 60 };
  const short = { ...beside, offsetWidth: 85 };
  const long = { ...beside, offsetWidth: 260 };

  test("not while everything is on the first line", () => {
    expect(needsOwnLine(brand, short, beside)).toBe(false);
    expect(needsOwnLine(brand, long, beside)).toBe(false);
  });

  test("when it has wrapped beneath the brand", () => {
    expect(needsOwnLine(brand, { offsetTop: 52, offsetWidth: 85 }, beneath)).toBe(true);
  });

  test("when it is long and only \"Logga ut\" was pushed down", () => {
    expect(needsOwnLine(brand, long, beneath)).toBe(true);
  });

  test("not when it is short and only \"Logga ut\" was pushed down", () => {
    expect(needsOwnLine(brand, short, beneath)).toBe(false);
  });
});

test("the width of the window alone never moves the name", async () => {
  const css = (await Bun.file(new URL("../styles.css", import.meta.url)).text()).replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => body!.includes("flex-basis: 100%"));
  const forTheName = rules.map(([, selector]) => selector!.trim()).filter((selector) => selector.includes(".who"));
  expect(forTheName).toEqual([".topbar.name-own-line .who"]);
});
