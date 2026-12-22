import { expect, test } from "bun:test";

// There are no browser tests, so what keeps a long word inside its box is checked in the stylesheet.
const css = (await Bun.file(new URL("../styles.css", import.meta.url)).text()).replace(/\/\*[\s\S]*?\*\//g, "");

/** Whether some rule outside a media query names exactly this selector and lets a long word break. */
const breaks = (selector: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some(
    ([, selectors, body]) => selectors!.split(",").some((one) => one.trim() === selector) && /overflow-wrap:\s*anywhere/.test(body!),
  );

// A title may be one word of 100 characters: the line about sharing, the questions and the notices all repeat it.
test.each([".rows > li", ".notice", ".error"])("a very long word breaks inside %s", (selector) => {
  expect(breaks(selector)).toBe(true);
});
