import { describe, expect, test } from "bun:test";
import { nameHasWrapped } from "./topbarName";

describe("whether the name in the bar is too long for the first line", () => {
  const brand = { offsetTop: 16, offsetHeight: 28 };

  test("beside the brand it stays where it is", () => {
    expect(nameHasWrapped(brand, { offsetTop: 18 })).toBe(false);
  });

  test("wrapped beneath the brand it is to have a line of its own", () => {
    expect(nameHasWrapped(brand, { offsetTop: 52 })).toBe(true);
  });
});

test("the width of the window alone never moves the name", async () => {
  const css = (await Bun.file(new URL("../styles.css", import.meta.url)).text()).replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => body!.includes("flex-basis: 100%"));
  const forTheName = rules.map(([, selector]) => selector!.trim()).filter((selector) => selector.includes(".who"));
  expect(forTheName).toEqual([".topbar.name-own-line .who"]);
});
