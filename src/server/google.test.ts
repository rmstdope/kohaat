import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { type FakeGoogle, startFakeGoogle } from "../dev/fakeGoogle";
import { GOOGLE_ENDPOINTS, type GoogleConfig, authorizationUrl, challengeFor, exchangeCode, googleFromEnv } from "./google";

const redirectUri = "http://localhost:5173/api/auth/google/callback";
const verifier = "a-verifier-long-enough-to-be-one-0123456789012345";
const NOW = 1_700_000_000_000;

let fake: FakeGoogle;
let config: GoogleConfig;

beforeAll(() => {
  fake = startFakeGoogle(0);
  config = { clientId: "kohaat-client", clientSecret: "secret", authUrl: fake.authUrl, tokenUrl: fake.tokenUrl };
});
afterAll(() => fake.stop());

const eva = { sub: "1001", email: "eva.lind@example.com", name: "Eva Lind", given_name: "Eva" };

/** Picks an account on the stand-in's page and returns the code it sends back. */
async function codeFor(claims: Record<string, string>): Promise<string> {
  const url = new URL(authorizationUrl(config, { redirectUri, state: "s", challenge: challengeFor(verifier) }));
  for (const [key, value] of Object.entries(claims)) url.searchParams.set(`claim.${key}`, value);
  const response = await fetch(url, { redirect: "manual" });
  return new URL(response.headers.get("Location")!).searchParams.get("code")!;
}

const exchange = (code: string, overrides: { verifier?: string; config?: GoogleConfig; now?: number } = {}) =>
  exchangeCode(overrides.config ?? config, { code, redirectUri, verifier: overrides.verifier ?? verifier, now: overrides.now ?? NOW });

test("Google is asked which account to use, with state and a PKCE challenge", () => {
  const url = new URL(authorizationUrl(config, { redirectUri, state: "the-state", challenge: "the-challenge" }));
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: "kohaat-client",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    prompt: "select_account",
    state: "the-state",
    code_challenge: "the-challenge",
    code_challenge_method: "S256",
  });
});

test("a code becomes the person's profile", async () => {
  expect(await exchange(await codeFor(eva))).toEqual({
    sub: "1001",
    email: "eva.lind@example.com",
    fullName: "Eva Lind",
    firstName: "Eva",
  });
});

test("without a first name the full name is used for it, and the other way round", async () => {
  const { given_name: _, ...noFirst } = eva;
  expect(await exchange(await codeFor(noFirst))).toMatchObject({ fullName: "Eva Lind", firstName: "Eva Lind" });
  const { name: __, ...noFull } = eva;
  expect(await exchange(await codeFor(noFull))).toMatchObject({ fullName: "Eva", firstName: "Eva" });
});

describe("a login is refused", () => {
  test.each([
    ["another application's token", { aud: "someone-else" }],
    ["a token not from Google", { iss: "https://evil.example" }],
    ["an expired token", { exp: String(NOW / 1000 - 1) }],
    ["an unverified address", { email_verified: "false" }],
    ["no address", { email: "" }],
    ["no name at all", { name: "", given_name: "" }],
  ])("for %s", async (_, wrong) => {
    await expect(exchange(await codeFor({ ...eva, ...wrong }))).rejects.toThrow();
  });

  test("with the wrong PKCE verifier", async () => {
    await expect(exchange(await codeFor(eva), { verifier: "another" })).rejects.toThrow();
  });

  test("when Google does not answer", async () => {
    const code = await codeFor(eva);
    await expect(exchange(code, { config: { ...config, tokenUrl: "http://127.0.0.1:1/token" } })).rejects.toThrow();
  });
});

test("the stand-in shows a page to choose an account, and only returns to this machine", async () => {
  const page = await fetch(authorizationUrl(config, { redirectUri, state: "s\"><b>", challenge: "c" }));
  const html = await page.text();
  expect(html).toContain('name="claim.email"');
  expect(html).not.toContain('s"><b>');

  const away = authorizationUrl(config, { redirectUri: "https://evil.example/cb", state: "s", challenge: "c" });
  expect((await fetch(away, { redirect: "manual" })).status).toBe(400);
});

test("the stand-in is never used in production", () => {
  const env = { GOOGLE_FAKE_URL: "http://127.0.0.1:8790", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" };
  expect(googleFromEnv(env)?.authUrl).toBe("http://127.0.0.1:8790/auth");
  expect(googleFromEnv({ ...env, NODE_ENV: "production" })).toEqual({ clientId: "id", clientSecret: "s", ...GOOGLE_ENDPOINTS });
  expect(googleFromEnv({ GOOGLE_FAKE_URL: env.GOOGLE_FAKE_URL, NODE_ENV: "production" })).toBeUndefined();
  expect(googleFromEnv({ GOOGLE_CLIENT_ID: "id" })).toBeUndefined();
});
