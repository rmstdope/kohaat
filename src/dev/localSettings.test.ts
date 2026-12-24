import { expect, test } from "bun:test";
import { localSettings } from "./localSettings";

test("an empty environment gets everything a local run needs", () => {
  expect(localSettings({})).toEqual({
    GOOGLE_FAKE_URL: "http://127.0.0.1:8790",
    MAIL_FAKE: "console",
    ADMIN_EMAIL: "admin@example.com",
    CONTACT_EMAIL: "kontakt@example.com",
  });
});

test("what is already set is left alone", () => {
  const set = { GOOGLE_FAKE_URL: "http://127.0.0.1:9999", MAIL_FAKE: "1", ADMIN_EMAIL: "a@b.se", CONTACT_EMAIL: "c@d.se" };
  expect(localSettings(set)).toEqual({});
});

test("an empty value counts as unset", () => {
  expect(localSettings({ ADMIN_EMAIL: "" }).ADMIN_EMAIL).toBe("admin@example.com");
});

test.each(["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"])("%s means the real Google, so no stand-in", (name) => {
  expect(localSettings({ [name]: "x" }).GOOGLE_FAKE_URL).toBeUndefined();
});

test("a mail service means real mail", () => {
  expect(localSettings({ SMTP_URL: "smtps://u:p@host:465" }).MAIL_FAKE).toBeUndefined();
});
