import { expect, test } from "bun:test";
import { standInUrl } from "./fakeGoogle";

test.each([undefined, ""])("with GOOGLE_FAKE_URL %p the stand-in listens where the local settings point", (value) => {
  expect(standInUrl(value).port).toBe("8790");
});

test("a set address decides where the stand-in listens", () => {
  expect(standInUrl("http://127.0.0.1:9999").port).toBe("9999");
});
