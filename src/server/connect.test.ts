/** An AI assistant connecting and reading, with the official MCP client doing the assistant's part. */
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, type OAuthClientProvider, StreamableHTTPClientTransport, auth } from "@modelcontextprotocol/client";
import { png } from "../dev/png";
import { Browser, type Person, admin, loggedIn, maja, testGoogle } from "../dev/signIn";
import type { AssistantConnection, ConnectRequest } from "../shared/api";
import type { Quiz } from "../shared/quiz";
import { type App, startApp } from "./app";
import { challengeFor } from "./google";

let dataDir: string;
let app: App;
let clock: number;

/** The web an assistant's pictures come from: one red square. */
const PICTURE_URL = "https://pictures.example/ren.png";
/** What happens while the web is asked, once. */
let meanwhile: (() => Promise<unknown>) | undefined;
const pictureNet = {
  resolve: async (host: string) => [host === "inside.example" ? "10.0.0.1" : "93.184.215.14"],
  get: async (url: URL) => {
    const work = meanwhile;
    meanwhile = undefined;
    await work?.();
    return url.href === PICTURE_URL ? new Response(new Uint8Array(png(8, 8))) : new Response("Not found", { status: 404 });
  },
};

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  clock = Date.now();
  app = await startApp({ port: 0, dataDir, revision: "test", google: testGoogle, adminEmail: admin.email, now: () => clock, pictureNet });
});

afterEach(async () => {
  await app.stop();
  rmSync(dataDir, { recursive: true, force: true });
});

const as = (person: Person) => loggedIn(at("/"), person);
/** By a loopback address, which is the one the client accepts without TLS. */
const at = (path: string) => {
  const url = new URL(path, app.url);
  url.hostname = "127.0.0.1";
  return url;
};
const location = (response: Response) => response.headers.get("Location")!;
const CALLBACK = "https://chatgpt.com/connector/callback";
const VERIFIER = "a-verifier-that-is-long-enough-to-be-one-0123456789";

async function register(body: unknown = { client_name: "ChatGPT", redirect_uris: [CALLBACK] }): Promise<Response> {
  return fetch(at("/oauth/register"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
const clientId = async (body?: unknown) => ((await (await register(body)).json()) as { client_id: string }).client_id;

function authorizeUrl(client: string, change: Record<string, string> = {}): string {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: client,
    redirect_uri: CALLBACK,
    code_challenge: challengeFor(VERIFIER),
    code_challenge_method: "S256",
    state: "xyz",
    resource: at("/mcp").href,
    ...change,
  });
  return `/oauth/authorize?${query}`;
}

/** The assistant sends the person here; gives the ticket the page that asks is opened with. */
async function ticketFor(client: string, change: Record<string, string> = {}): Promise<string> {
  const response = await fetch(at(authorizeUrl(client, change)), { redirect: "manual" });
  expect(response.status).toBe(302);
  return location(response).replace("/connect/", "");
}

const token = (body: Record<string, string>) => fetch(at("/oauth/token"), { method: "POST", body: new URLSearchParams(body) });

interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

/** The whole way by hand: register, ask, allow, fetch the token. */
async function connect(who: Browser, name = "ChatGPT"): Promise<Tokens> {
  const client = await clientId({ client_name: name, redirect_uris: [CALLBACK] });
  const ticket = await ticketFor(client);
  const { account } = (await (await who.fetch(`/api/connect/${ticket}`)).json()) as ConnectRequest;
  const allowed = (await (await who.fetch(`/api/connect/${ticket}/allow`, { method: "POST", body: { account: account!.email } })).json()) as { redirectTo: string };
  const code = new URL(allowed.redirectTo).searchParams.get("code")!;
  const response = await token({ grant_type: "authorization_code", client_id: client, redirect_uri: CALLBACK, code, code_verifier: VERIFIER });
  expect(response.status).toBe(200);
  return (await response.json()) as Tokens;
}

async function reader(access: string, mode: "auto" | "legacy" = "auto"): Promise<Client> {
  const client = new Client({ name: "test", version: "1" }, { versionNegotiation: { mode } });
  await client.connect(new StreamableHTTPClientTransport(at("/mcp"), { requestInit: { headers: { Authorization: `Bearer ${access}` } } }));
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as { text: string }[];
  return { isError: result.isError === true, text: first!.text };
}
const listed = async (client: Client) => (JSON.parse((await call(client, "list_quizzes")).text) as { quizzes: unknown[] }).quizzes;

const question = { text: "Vad heter tomtens första ren?", answers: ["Rudolf", "Dasher"], correctIndex: 0, timeLimitSeconds: 20 };

async function makeQuiz(who: Browser, title: string, shared = false, questions = [question]): Promise<number> {
  const created = await who.fetch("/api/quizzes", { method: "POST", body: { title, description: "Om julen", questions } });
  const { quiz } = (await created.json()) as { quiz: Quiz };
  if (shared) await who.fetch(`/api/quizzes/${quiz.id}/shared`, { method: "PUT", body: { shared: true } });
  return quiz.id;
}

const assistants = async (who: Browser) =>
  ((await (await who.fetch("/api/account/assistants")).json()) as { assistants: AssistantConnection[] }).assistants;

describe("what an assistant finds out", () => {
  test("a request without a token is sent to the metadata", async () => {
    const response = await fetch(at("/mcp"), { method: "POST", body: "{}" });
    expect(response.status).toBe(401);
    const origin = at("/").origin;
    expect(response.headers.get("WWW-Authenticate")).toBe(`Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`);
    const resource = await (await fetch(at("/.well-known/oauth-protected-resource/mcp"))).json();
    expect(resource).toMatchObject({ resource: `${origin}/mcp`, authorization_servers: [origin] });
    const server = await (await fetch(at("/.well-known/oauth-authorization-server"))).json();
    expect(server).toMatchObject({
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      code_challenge_methods_supported: ["S256"],
      authorization_response_iss_parameter_supported: true,
    });
  });

  test("an unknown well-known address is not the application", async () => {
    expect((await fetch(at("/.well-known/openid-configuration"))).status).toBe(404);
  });

  test("a bad token says that it is bad", async () => {
    const response = await fetch(at("/mcp"), { method: "POST", headers: { Authorization: "Bearer nonsense" }, body: "{}" });
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
  });
});

describe("registering", () => {
  test.each([
    ["https://chatgpt.com/cb", 201],
    ["http://localhost:4000/callback", 201],
    ["http://127.0.0.1/", 201],
    ["cursor://anysphere.cursor-mcp/oauth/callback", 201],
    ["http://evil.example/cb", 400],
    ["javascript:alert(1)", 400],
    ["data:text/html,hi", 400],
    ["https://chatgpt.com/cb#part", 400],
    ["not an address", 400],
  ])("%s answers %i", async (uri, status) => {
    expect((await register({ redirect_uris: [uri] })).status).toBe(status);
  });

  test("needs an address to go back to", async () => {
    expect((await register({ redirect_uris: [] })).status).toBe(400);
    expect((await register("nonsense")).status).toBe(400);
  });
});

describe("the page that asks", () => {
  test("shows the assistant's name, where one goes back, and who is logged in", async () => {
    const ticket = await ticketFor(await clientId());
    const asked = async (who: Browser) => (await (await who.fetch(`/api/connect/${ticket}`)).json()) as ConnectRequest;
    expect(await asked(new Browser(app.url))).toEqual({ name: "ChatGPT", destination: "chatgpt.com", account: null });
    expect(await asked(await as(maja))).toEqual({ name: "ChatGPT", destination: "chatgpt.com", account: { name: "Maja", email: maja.email } });
  });

  test("a program on this computer, on any port, and without a name", async () => {
    const client = await clientId({ redirect_uris: ["http://localhost:3000/callback"] });
    const ticket = await ticketFor(client, { redirect_uri: "http://localhost:51234/callback" });
    const asked = await (await fetch(at(`/api/connect/${ticket}`))).json();
    expect(asked).toEqual({ name: null, destination: null, account: null });
  });

  test.each([
    ["an unknown client", { client_id: "nonsense" }],
    ["another address than the registered", { redirect_uri: "https://evil.example/cb" }],
    ["no PKCE", { code_challenge: "" }],
    ["plain PKCE", { code_challenge_method: "plain" }],
    ["another response type", { response_type: "token" }],
    ["another resource", { resource: "https://elsewhere.example/mcp" }],
  ])("a wrong link (%s) sends nobody anywhere", async (_, change) => {
    const response = await fetch(at(authorizeUrl(await clientId(), change as Record<string, string>)), { redirect: "manual" });
    expect(location(response)).toBe("/connect?error=link");
  });

  test("a ticket is used once, and not after an hour, and cannot be made up", async () => {
    const who = await as(maja);
    const client = await clientId();
    const used = await ticketFor(client);
    expect((await who.fetch(`/api/connect/${used}/allow`, { method: "POST", body: { account: maja.email } })).status).toBe(200);
    const again = await who.fetch(`/api/connect/${used}/allow`, { method: "POST", body: { account: maja.email } });
    expect(await again.json()).toEqual({ error: "connect-late" });
    expect((await who.fetch(`/api/connect/${used}`)).status).toBe(404);

    const old = await ticketFor(client);
    clock += 60 * 60 * 1000;
    expect((await who.fetch(`/api/connect/${old}`)).status).toBe(404);
    expect((await who.fetch("/api/connect/made.up")).status).toBe(404);
    const fresh = await ticketFor(client);
    expect((await who.fetch(`/api/connect/${fresh}x`)).status).toBe(404);
  });

  test("allowing needs a login, and no other site may do it", async () => {
    const ticket = await ticketFor(await clientId());
    expect((await new Browser(app.url).fetch(`/api/connect/${ticket}/allow`, { method: "POST", body: { account: maja.email } })).status).toBe(401);
    const who = await as(maja);
    const crossSite = await who.fetch(`/api/connect/${ticket}/allow`, { method: "POST", body: {}, headers: { Origin: "https://evil.example" } });
    expect(crossSite.status).toBe(403);
  });

  test("another account logged in meanwhile is not connected", async () => {
    const who = await as(maja);
    const ticket = await ticketFor(await clientId());
    const response = await who.fetch(`/api/connect/${ticket}/allow`, { method: "POST", body: { account: "anna@example.com" } });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "account-changed" });
    expect((await who.fetch(`/api/connect/${ticket}`)).status).toBe(200);
  });

  test("\"Avbryt\" connects nothing and leads back", async () => {
    const who = await as(maja);
    const ticket = await ticketFor(await clientId());
    const answer = (await (await who.fetch(`/api/connect/${ticket}/deny`, { method: "POST", body: {} })).json()) as { redirectTo: string };
    const back = new URL(answer.redirectTo);
    expect(back.origin + back.pathname).toBe(CALLBACK);
    expect(Object.fromEntries(back.searchParams)).toEqual({ error: "access_denied", state: "xyz", iss: at("/").origin });
    expect(await assistants(who)).toEqual([]);
  });

  test("the page is not to be framed", async () => {
    const response = await fetch(at("/connect/abc"));
    expect(response.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
  });
});

describe("tokens", () => {
  test("the official client finds its way in by itself", async () => {
    const who = await as(maja);
    let saved: unknown;
    let information: unknown;
    let verifier = "";
    let sentTo: URL | undefined;
    const provider = {
      redirectUrl: "http://localhost:8976/callback",
      clientMetadata: { client_name: "Claude Code", redirect_uris: ["http://localhost:8976/callback"] },
      clientInformation: () => information,
      saveClientInformation: (value: unknown) => void (information = value),
      tokens: () => saved,
      saveTokens: (value: unknown) => void (saved = value),
      redirectToAuthorization: (url: URL) => void (sentTo = url),
      saveCodeVerifier: (value: string) => void (verifier = value),
      codeVerifier: () => verifier,
    } as unknown as OAuthClientProvider;

    expect(await auth(provider, { serverUrl: at("/mcp") })).toBe("REDIRECT");
    const asked = await fetch(sentTo!, { redirect: "manual" });
    const ticket = location(asked).replace("/connect/", "");
    const allowed = (await (await who.fetch(`/api/connect/${ticket}/allow`, { method: "POST", body: { account: maja.email } })).json()) as { redirectTo: string };
    const back = new URL(allowed.redirectTo).searchParams;
    expect(await auth(provider, { serverUrl: at("/mcp"), authorizationCode: back.get("code")!, iss: back.get("iss")! })).toBe("AUTHORIZED");
    const client = await reader((saved as { access_token: string }).access_token);
    expect(await listed(client)).toEqual([]);
    expect((await assistants(who)).map((a) => a.name)).toEqual(["Claude Code"]);
  });

  test("the access token is renewed with the refresh token", async () => {
    const who = await as(maja);
    const client = await clientId();
    const ticket = await ticketFor(client);
    const allowed = (await (await who.fetch(`/api/connect/${ticket}/allow`, { method: "POST", body: { account: maja.email } })).json()) as { redirectTo: string };
    const code = new URL(allowed.redirectTo).searchParams.get("code")!;
    const exchange = { grant_type: "authorization_code", client_id: client, redirect_uri: CALLBACK, code, code_verifier: VERIFIER };
    const first = (await (await token(exchange)).json()) as Tokens;
    expect(first).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    expect(await (await token(exchange)).json()).toEqual({ error: "invalid_grant" });
    const renewed = await token({ grant_type: "refresh_token", client_id: client, refresh_token: first.refresh_token });
    expect(renewed.status).toBe(200);
    expect(renewed.headers.get("Cache-Control")).toBe("no-store");
  });

  test.each([
    [{ grant_type: "password" }, "unsupported_grant_type"],
    [{ grant_type: "refresh_token" }, "invalid_request"],
    [{ grant_type: "refresh_token", client_id: "c", refresh_token: "nonsense" }, "invalid_grant"],
  ])("%j is refused with %s", async (body, error) => {
    const response = await token(body as Record<string, string>);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
  });
});

describe("reading", () => {
  test.each(["auto", "legacy"] as const)("the tools, over the %s protocol", async (mode) => {
    const who = await as(maja);
    const client = await reader((await connect(who)).access_token, mode);
    const { tools } = await client.listTools();
    expect(tools.map((tool) => [tool.name, tool.title, tool.annotations?.readOnlyHint])).toEqual([
      ["list_quizzes", "Lista quiz", true],
      ["read_quiz", "Läs quiz", true],
      ["create_quiz", "Skapa quiz", false],
      ["update_quiz", "Ändra quiz", false],
      ["delete_quiz", "Ta bort quiz", false],
      ["add_question", "Lägg till fråga", false],
      ["update_question", "Ändra fråga", false],
      ["remove_question", "Ta bort fråga", false],
      ["move_question", "Flytta fråga", false],
      ["set_picture", "Sätt bild", false],
      ["share_quiz", "Dela quiz", false],
      ["unshare_quiz", "Sluta dela quiz", false],
    ]);
    expect(tools.find((tool) => tool.name === "delete_quiz")!.description).toContain("går inte att ångra");
    expect(client.getServerVersion()?.name).toBe("Kohaat");
    expect(await listed(client)).toEqual([]);
  });

  test("one's own and others' shared, and nothing else", async () => {
    const who = await as(maja);
    const other = await as({ email: "anna@example.com", name: "Anna Ek", given_name: "Anna" });
    const own = await makeQuiz(who, "Julafton");
    const theirs = await makeQuiz(other, "Julquiz", true);
    const hidden = await makeQuiz(other, "Hemligt");
    const client = await reader((await connect(who)).access_token);
    expect(await listed(client)).toEqual([
      { id: own, title: "Julafton", questionCount: 1, own: true, shared: false },
      { id: theirs, title: "Julquiz", questionCount: 1, own: false, madeBy: "Anna" },
    ]);
    const image = "0123456789abcdef0123456789abcdef";
    const pictured = await makeQuiz(who, "Bilder", false, [{ ...question, imageId: image } as typeof question]);
    expect(JSON.parse((await call(client, "read_quiz", { id: pictured })).text)).toEqual({
      title: "Bilder",
      description: "Om julen",
      version: expect.any(String),
      questions: [
        {
          number: 1,
          question: question.text,
          answers: [
            { text: "Rudolf", correct: true },
            { text: "Dasher", correct: false },
          ],
          timeLimitSeconds: 20,
          hasPicture: true,
        },
      ],
    });
    expect(await call(client, "read_quiz", { id: hidden })).toEqual({ isError: true, text: "Hittades inte." });
    await other.fetch(`/api/quizzes/${theirs}/shared`, { method: "PUT", body: { shared: false } });
    expect(await call(client, "read_quiz", { id: theirs })).toEqual({ isError: true, text: "Hittades inte." });

    // What went wrong inside stays on the server.
    const db = new Database(join(dataDir, "kohaat.sqlite"));
    db.query("UPDATE quizzes SET questions = 'broken' WHERE id = ?").run(hidden);
    db.close();
    await who.fetch(`/api/quizzes/${theirs}`);
    const logged = spyOn(console, "error").mockImplementation(() => {});
    const again = await connect(other);
    expect(await call(await reader(again.access_token), "read_quiz", { id: hidden })).toEqual({ isError: true, text: "Något gick fel. Försök igen." });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  test("the administrator's assistant reads no more than anybody's", async () => {
    const hidden = await makeQuiz(await as(maja), "Hemligt");
    const client = await reader((await connect(await as(admin))).access_token);
    expect(await listed(client)).toEqual([]);
    expect((await call(client, "read_quiz", { id: hidden })).isError).toBe(true);
  });
});

const asked = (text: string, previousNumber: number | null = null, correct = [true, false]) => ({
  previousNumber,
  question: text,
  answers: [
    { text: "Rudolf", correct: correct[0]! },
    { text: "Dasher", correct: correct[1]! },
  ],
});
const read = async (client: Client, id: number) =>
  JSON.parse((await call(client, "read_quiz", { id })).text) as {
    title: string;
    description: string;
    version: string;
    questions: { number: number; question: string; timeLimitSeconds: number; hasPicture: boolean }[];
  };
const stored = async (who: Browser, id: number) => ((await (await who.fetch(`/api/quizzes/${id}`)).json()) as { quiz: Quiz }).quiz;
const PICTURE = "0123456789abcdef0123456789abcdef";

describe("changing", () => {
  test("creates a private quiz, also one without questions", async () => {
    const who = await as(maja);
    const client = await reader((await connect(who)).access_token);
    const made = JSON.parse((await call(client, "create_quiz", { title: " Rymden ", questions: [asked("Vad?")] })).text);
    expect(made).toEqual({ id: expect.any(Number), title: "Rymden", version: expect.any(String) });
    expect(await stored(who, made.id)).toMatchObject({
      title: "Rymden",
      description: "",
      questions: [{ text: "Vad?", answers: ["Rudolf", "Dasher"], correctIndex: 0, timeLimitSeconds: 20 }],
    });
    expect((await call(client, "create_quiz", { title: "Tomt" })).isError).toBe(false);
    expect((await listed(client)) as object[]).toEqual([
      expect.objectContaining({ title: "Rymden", shared: false }),
      expect.objectContaining({ title: "Tomt", questionCount: 0, shared: false }),
    ]);
  });

  test("what is not accepted is named with its question, and nothing is saved", async () => {
    const who = await as(maja);
    const client = await reader((await connect(who)).access_token);
    const create = (questions: unknown[], title = "Rymden") => call(client, "create_quiz", { title, questions });
    expect(await create([], "  ")).toEqual({ isError: true, text: "Quizet behöver en titel (högst 100 tecken)." });
    expect(await create([asked("Ett?"), asked("x".repeat(301))])).toEqual({
      isError: true,
      text: "Fråga 2 saknar frågetext (högst 300 tecken).",
    });
    expect(await create([asked("Ett?", null, [false, false])])).toEqual({ isError: true, text: "Fråga 1 saknar ett rätt svar." });
    expect(await create([asked("Ett?", null, [true, true])])).toEqual({ isError: true, text: "Fråga 1 får bara ha ett rätt svar." });
    expect(await create([{ ...asked("Ett?"), timeLimitSeconds: 15 }])).toEqual({ isError: true, text: "Fråga 1 har en ogiltig tid." });
    expect(await listed(client)).toEqual([]);
  });

  test("a quiz at the editor's limits fits", async () => {
    const client = await reader((await connect(await as(maja))).access_token);
    const answer = (correct: boolean) => ({ text: "å".repeat(100), correct });
    const full = { previousNumber: null, question: "ö".repeat(300), answers: [answer(true), answer(false), answer(false), answer(false)] };
    const made = await call(client, "create_quiz", { title: "Stort", questions: Array.from({ length: 100 }, () => full) });
    expect(made.isError).toBe(false);
  });

  test("changes what is given, keeps sharing, and pictures follow their questions", async () => {
    const who = await as(maja);
    const pictured = { ...question, text: "Med bild?", imageId: PICTURE };
    const id = await makeQuiz(who, "Julafton", true, [question, pictured]);
    const client = await reader((await connect(who)).access_token);
    const before = await read(client, id);

    const renamed = JSON.parse((await call(client, "update_quiz", { id, version: before.version, title: "Jul" })).text);
    expect(await stored(who, id)).toMatchObject({ title: "Jul", description: "Om julen", questions: [question, pictured] });

    const answered = await call(client, "update_quiz", {
      id,
      version: renamed.version,
      description: "Ny",
      questions: [{ ...asked("Nu med bild?", 2), timeLimitSeconds: 30 }, asked("Ny fråga?")],
    });
    expect(answered.isError).toBe(false);
    const after = await stored(who, id);
    expect(after.questions).toEqual([
      { text: "Nu med bild?", answers: ["Rudolf", "Dasher"], correctIndex: 0, timeLimitSeconds: 30, imageId: PICTURE },
      { text: "Ny fråga?", answers: ["Rudolf", "Dasher"], correctIndex: 0, timeLimitSeconds: 20 },
    ]);
    expect((await listed(client)) as object[]).toEqual([expect.objectContaining({ shared: true })]);
  });

  test("a question that says it was one that never was", async () => {
    const who = await as(maja);
    const id = await makeQuiz(who, "Julafton");
    const client = await reader((await connect(who)).access_token);
    const { version } = await read(client, id);
    expect(await call(client, "update_quiz", { id, version, questions: [asked("Ett?", 2)] })).toEqual({
      isError: true,
      text: "Fråga 1: det fanns ingen fråga 2 i quizet du läste.",
    });
  });

  test("not written over a change made since it was read", async () => {
    const who = await as(maja);
    const id = await makeQuiz(who, "Julafton");
    const client = await reader((await connect(who)).access_token);
    const { version } = await read(client, id);
    await who.fetch(`/api/quizzes/${id}`, { method: "PUT", body: { title: "Ändrat", questions: [question] } });
    expect(await call(client, "update_quiz", { id, version, title: "Mitt" })).toEqual({
      isError: true,
      text: "Quizet har ändrats sedan du läste det. Läs det igen innan du ändrar det.",
    });
    expect((await stored(who, id)).title).toBe("Ändrat");
  });

  test("shares, stops sharing and deletes", async () => {
    const who = await as(maja);
    const id = await makeQuiz(who, "Julafton");
    const client = await reader((await connect(who)).access_token);
    const shared = async () => ((await listed(client)) as { shared: boolean }[])[0]!.shared;
    expect((await call(client, "share_quiz", { id })).isError).toBe(false);
    expect(await shared()).toBe(true);
    expect((await call(client, "unshare_quiz", { id })).isError).toBe(false);
    expect(await shared()).toBe(false);
    expect((await call(client, "delete_quiz", { id })).isError).toBe(false);
    expect(await listed(client)).toEqual([]);
    expect(await call(client, "delete_quiz", { id })).toEqual({ isError: true, text: "Hittades inte." });
  });

  test.each([maja, admin])("nobody else's quiz is touched, by $name's assistant either", async (person) => {
    const other = await as({ email: "anna@example.com", name: "Anna Ek", given_name: "Anna" });
    const theirs = await makeQuiz(other, "Julquiz", true);
    const hidden = await makeQuiz(other, "Hemligt");
    const client = await reader((await connect(await as(person))).access_token);
    const { version } = await read(client, theirs);
    const changes = (id: number) =>
      [
        ["update_quiz", { id, version, title: "Kapat" }],
        ["set_picture", { id, version, number: 1, url: PICTURE_URL }],
        ["add_question", { id, version, ...asked("Kapat?") }],
        ["update_question", { id, version, number: 1, question: "Kapat?" }],
        ["remove_question", { id, version, number: 1 }],
        ["move_question", { id, version, number: 1, to: 1 }],
        ["delete_quiz", { id }],
        ["share_quiz", { id }],
        ["unshare_quiz", { id }],
      ] as const;
    for (const [tool, args] of changes(theirs)) {
      expect(await call(client, tool, args)).toEqual({ isError: true, text: "Du kan bara ändra dina egna quiz." });
    }
    for (const [tool, args] of changes(hidden)) {
      expect(await call(client, tool, args)).toEqual({ isError: true, text: "Hittades inte." });
    }
    expect((await stored(other, theirs)).title).toBe("Julquiz");
    expect((await stored(other, hidden)).title).toBe("Hemligt");
  });

  test("one connected while it could only read is told so, goes on reading, and changes nothing", async () => {
    const who = await as(maja);
    const id = await makeQuiz(who, "Julafton");
    const tokens = await connect(who);
    const db = new Database(join(dataDir, "kohaat.sqlite"));
    db.run("UPDATE connections SET can_change = 0");
    db.close();
    const client = await reader(tokens.access_token);
    const { version } = await read(client, id);
    const refused = {
      isError: true,
      text: "Du får bara läsa dina quiz. Anslut Kohaat igen och tryck på Tillåt, så kan du ändra dem.",
    };
    expect(await call(client, "create_quiz", { title: "Nytt" })).toEqual(refused);
    expect(await call(client, "update_quiz", { id, version, title: "Nytt" })).toEqual(refused);
    expect(await call(client, "set_picture", { id, version, number: 1, url: PICTURE_URL })).toEqual(refused);
    expect(await call(client, "add_question", { id, version, ...asked("Nytt?") })).toEqual(refused);
    expect(await call(client, "update_question", { id, version, number: 1, question: "Nytt?" })).toEqual(refused);
    expect(await call(client, "remove_question", { id, version, number: 1 })).toEqual(refused);
    expect(await call(client, "move_question", { id, version, number: 1, to: 1 })).toEqual(refused);
    for (const tool of ["delete_quiz", "share_quiz", "unshare_quiz"]) expect(await call(client, tool, { id })).toEqual(refused);
    expect((await listed(client)) as object[]).toEqual([expect.objectContaining({ title: "Julafton", shared: false })]);
  });
});

describe("one question at a time", () => {
  const first = { ...question, text: "Ett?", imageId: PICTURE };
  const second = { ...question, text: "Två?", timeLimitSeconds: 60, imageId: "f".repeat(32) };
  const third = { ...question, text: "Tre?" };

  async function setUp(questions = [first, second, third]) {
    const who = await as(maja);
    const id = await makeQuiz(who, "Julafton", true, questions);
    const client = await reader((await connect(who)).access_token);
    const { version } = await read(client, id);
    const run = (tool: string, args: Record<string, unknown>) => call(client, tool, { id, version, ...args });
    const questionsNow = async () => (await stored(who, id)).questions;
    return { who, id, client, version, run, questionsNow };
  }

  test("adds a question last, or at the place asked for", async () => {
    const { who, id, client, run, questionsNow } = await setUp();
    const added = JSON.parse((await run("add_question", asked("Sist?"))).text);
    expect(added).toEqual({ id, title: "Julafton", number: 4, version: (await read(client, id)).version, questionCount: 4 });
    const last = { text: "Sist?", answers: ["Rudolf", "Dasher"], correctIndex: 0, timeLimitSeconds: 20 };
    expect(await questionsNow()).toEqual([first, second, third, last]);
    const between = await call(client, "add_question", { id, version: added.version, number: 2, ...asked("Mellan?"), timeLimitSeconds: 10 });
    expect(JSON.parse(between.text)).toMatchObject({ number: 2, questionCount: 5 });
    expect(await questionsNow()).toEqual([first, { ...last, text: "Mellan?", timeLimitSeconds: 10 }, second, third, last]);
    expect(await stored(who, id)).toMatchObject({ title: "Julafton", description: "Om julen" });
    expect((await listed(client)) as object[]).toEqual([expect.objectContaining({ shared: true })]);
  });

  test("changes only what is given of one question, and its picture stays", async () => {
    const { client, id, run, questionsNow } = await setUp();
    const worded = JSON.parse((await run("update_question", { number: 2, question: "Andra?" })).text);
    expect(worded).toMatchObject({ number: 2, questionCount: 3 });
    expect(await questionsNow()).toEqual([first, { ...second, text: "Andra?" }, third]);
    const answers = [
      { text: "Nej", correct: false },
      { text: "Kanske", correct: false },
      { text: "Ja", correct: true },
    ];
    const answered = await call(client, "update_question", { id, version: worded.version, number: 2, answers, timeLimitSeconds: 30 });
    expect(answered.isError).toBe(false);
    const changed = { ...second, text: "Andra?", answers: ["Nej", "Kanske", "Ja"], correctIndex: 2, timeLimitSeconds: 30 };
    expect(await questionsNow()).toEqual([first, changed, third]);
  });

  test("removes one question, also the last one left", async () => {
    const { run, questionsNow } = await setUp();
    const removed = JSON.parse((await run("remove_question", { number: 2 })).text);
    expect(removed).toMatchObject({ number: 2, questionCount: 2 });
    expect(await questionsNow()).toEqual([first, third]);
    const only = await setUp([first]);
    expect((await only.run("remove_question", { number: 1 })).isError).toBe(false);
    expect(await only.questionsNow()).toEqual([]);
  });

  test("moves a question, with its picture, to another place", async () => {
    const { client, id, run, questionsNow } = await setUp();
    const down = JSON.parse((await run("move_question", { number: 1, to: 3 })).text);
    expect(down).toMatchObject({ number: 3, questionCount: 3 });
    expect(await questionsNow()).toEqual([second, third, first]);
    expect((await call(client, "move_question", { id, version: down.version, number: 2, to: 1 })).isError).toBe(false);
    expect(await questionsNow()).toEqual([third, second, first]);
  });

  test.each([
    ["update_question", { number: 4, question: "Fyra?" }, "Quizet har ingen fråga 4."],
    ["remove_question", { number: 0 }, "Quizet har ingen fråga 0."],
    ["move_question", { number: 4, to: 1 }, "Quizet har ingen fråga 4."],
    ["move_question", { number: 1, to: 4 }, "Det finns ingen plats 4 i quizet."],
    ["add_question", { ...asked("Fem?"), number: 5 }, "Det finns ingen plats 5 i quizet."],
    ["add_question", { ...asked("Ett?", null, [true, true]), number: 2 }, "Fråga 2 får bara ha ett rätt svar."],
    ["update_question", { number: 3, answers: asked("", null, [true, true]).answers }, "Fråga 3 får bara ha ett rätt svar."],
    ["update_question", { number: 3, question: " " }, "Fråga 3 saknar frågetext (högst 300 tecken)."],
    ["update_question", { number: 2, timeLimitSeconds: 15 }, "Fråga 2 har en ogiltig tid."],
  ])("%s with %o is refused, and nothing is changed", async (tool, args, text) => {
    const { run, questionsNow } = await setUp();
    expect(await run(tool, args)).toEqual({ isError: true, text });
    expect(await questionsNow()).toEqual([first, second, third]);
  });

  test("no question is added to a full quiz", async () => {
    const full = Array.from({ length: 100 }, () => third);
    const { run, questionsNow } = await setUp(full);
    expect(await run("add_question", asked("En till?"))).toEqual({ isError: true, text: "Ett quiz får ha högst 100 frågor." });
    expect(await questionsNow()).toEqual(full);
  });

  test("a time left out of a change is not said to become the default", async () => {
    const { client } = await setUp();
    const { tools } = await client.listTools();
    const schema = tools.find((tool) => tool.name === "update_question")!.inputSchema;
    const { timeLimitSeconds } = schema.properties as Record<string, { description: string }>;
    expect(timeLimitSeconds!.description).toBe("Sekunder att svara: 10, 20, 30, 60.");
  });

  test("not written over a change made since the quiz was read", async () => {
    const { who, id, run, questionsNow } = await setUp();
    await who.fetch(`/api/quizzes/${id}`, { method: "PUT", body: { title: "Ändrat", questions: [third] } });
    for (const [tool, args] of [
      ["add_question", asked("Ny?")],
      ["update_question", { number: 1, question: "Ny?" }],
      ["remove_question", { number: 1 }],
      ["move_question", { number: 1, to: 1 }],
    ] as const) {
      expect(await run(tool, args)).toEqual({ isError: true, text: "Quizet har ändrats sedan du läste det. Läs det igen innan du ändrar det." });
    }
    expect(await questionsNow()).toEqual([third]);
  });
});

describe("pictures", () => {
  async function setUp(questions = [question]) {
    const who = await as(maja);
    const id = await makeQuiz(who, "Julafton", false, questions);
    const client = await reader((await connect(who)).access_token);
    const { version } = await read(client, id);
    const set = (args: Record<string, unknown> = {}) => call(client, "set_picture", { id, version, number: 1, url: PICTURE_URL, ...args });
    return { who, id, client, set };
  }
  const pictures = () => readdirSync(join(dataDir, "images"));

  test("put on the question asked for, where the quiz and a game show it", async () => {
    const { who, id, client, set } = await setUp([question, { ...question, text: "Nummer två?" }]);
    const answered = await set({ number: 2 });
    expect(answered.isError).toBe(false);
    const { questions } = await stored(who, id);
    expect(questions.map(({ imageId }) => imageId !== undefined)).toEqual([false, true]);
    const shown = await fetch(at(`/api/images/${questions[1]!.imageId}`));
    expect(shown.headers.get("Content-Type")).toBe("image/jpeg");
    expect(await new Bun.Image(await shown.bytes()).metadata()).toMatchObject({ format: "jpeg", width: 8, height: 8 });
    const after = await read(client, id);
    expect(JSON.parse(answered.text)).toEqual({ id, title: "Julafton", number: 2, version: after.version });
    expect(after.questions.map((asked) => asked.hasPicture)).toEqual([false, true]);
  });

  test("replaces the one that was there", async () => {
    const { who, id, set } = await setUp([{ ...question, imageId: PICTURE } as typeof question]);
    expect((await set()).isError).toBe(false);
    const [first] = (await stored(who, id)).questions;
    expect(first!.imageId).not.toBe(PICTURE);
  });

  test("not on a question that is not there, nor over a change, and nothing is fetched into storage", async () => {
    const { who, id, set } = await setUp();
    expect(await set({ number: 2 })).toEqual({ isError: true, text: "Quizet har ingen fråga 2." });
    await who.fetch(`/api/quizzes/${id}`, { method: "PUT", body: { title: "Ändrat", questions: [question] } });
    expect(await set()).toEqual({ isError: true, text: "Quizet har ändrats sedan du läste det. Läs det igen innan du ändrar det." });
    expect(pictures()).toEqual([]);
  });

  test("not written over a change made while the picture was fetched", async () => {
    const { who, id, set } = await setUp();
    meanwhile = () => who.fetch(`/api/quizzes/${id}`, { method: "PUT", body: { title: "Ändrat", questions: [question] } });
    expect(await set()).toEqual({ isError: true, text: "Quizet har ändrats sedan du läste det. Läs det igen innan du ändrar det." });
    expect(await stored(who, id)).toMatchObject({ title: "Ändrat", questions: [question] });
  });

  test.each([
    ["http://pictures.example/ren.png", "Adressen går inte att hämta från. Den måste börja med https:// och vara öppen på internet."],
    ["https://inside.example/ren.png", "Adressen går inte att hämta från. Den måste börja med https:// och vara öppen på internet."],
    ["https://pictures.example/finns-inte.png", "Det gick inte att hämta något från adressen."],
  ])("%s is refused and the quiz is left alone", async (url, text) => {
    const { who, id, set } = await setUp();
    expect(await set({ url })).toEqual({ isError: true, text });
    expect((await stored(who, id)).questions).toEqual([question]);
    expect(pictures()).toEqual([]);
  });

  test("an account fetches at most 100 in ten minutes", async () => {
    const { set } = await setUp();
    const missing = () => set({ url: "https://pictures.example/finns-inte.png" });
    for (let i = 0; i < 100; i++) await missing();
    expect(await missing()).toEqual({ isError: true, text: "För många bilder på kort tid. Vänta några minuter och försök igen." });
    clock += 10 * 60 * 1000;
    expect((await set()).isError).toBe(false);
  });
});

describe("on the account's own page", () => {
  test("listed with when it was last used, and gone at once when disconnected", async () => {
    const who = await as(maja);
    const tokens = await connect(who);
    const client = await reader(tokens.access_token);
    await client.listTools();
    const [before] = await assistants(who);
    expect(before).toEqual({ id: before!.id, name: "ChatGPT", connectedAt: clock, lastUsedAt: null, canChange: true });
    clock += 1000;
    await listed(client);
    expect((await assistants(who))[0]!.lastUsedAt).toBe(clock);

    const response = await who.fetch(`/api/account/assistants/${before!.id}`, { method: "DELETE" });
    expect(response.status).toBe(200);
    expect(await assistants(who)).toEqual([]);
    await expect(client.callTool({ name: "list_quizzes", arguments: {} })).rejects.toThrow();
  });

  test("logging out keeps it, deleting the account ends it", async () => {
    const who = await as(maja);
    const tokens = await connect(who);
    await who.fetch("/api/logout", { method: "POST", body: {} });
    await reader(tokens.access_token);
    const again = await as(maja);
    await again.fetch("/api/account", { method: "DELETE" });
    await expect(reader(tokens.access_token)).rejects.toThrow();
  });

  test("a new password says whether assistants were disconnected", async () => {
    const who = new Browser(at("/"));
    const email = "anna@example.com";
    await who.logIn({ email, name: "Anna Ek", given_name: "Anna" });
    const db = new Database(join(dataDir, "kohaat.sqlite"));
    db.query("UPDATE users SET password_hash = ? WHERE email = ?").run(await Bun.password.hash("hemligt-nog-1"), email);
    db.close();
    await connect(who);
    const change = async (current: string, password: string) =>
      (await who.fetch("/api/account/password", { method: "PUT", body: { current, password } })).json();
    expect(await change("hemligt-nog-1", "hemligt-nog-2")).toEqual({ disconnected: true });
    expect(await change("hemligt-nog-2", "hemligt-nog-3")).toEqual({ disconnected: false });
  });

  test("needs a login", async () => {
    expect((await fetch(at("/api/account/assistants"))).status).toBe(401);
  });
});
