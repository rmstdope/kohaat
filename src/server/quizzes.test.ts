import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Person, admin, loggedIn, testGoogle } from "../dev/signIn";
import type { QuizInput } from "../shared/quiz";
import { type App, startApp } from "./app";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
let dataDir: string;
let app: App;
let clock: number;

const start = () =>
  startApp({ port: 0, dataDir, revision: "test", google: testGoogle, adminEmail: admin.email, now: () => clock });

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), "kohaat-"));
  clock = Date.now();
  app = await start();
});

afterEach(async () => {
  await app.stop();
  rmSync(dataDir, { recursive: true, force: true });
});

/** A logged-in client that keeps its session cookie. */
async function login(person: Person) {
  const { cookie } = await loggedIn(app.url, person);

  const send = async (method: string, path: string, body?: BodyInit, contentType?: string) => {
    const result = await fetch(new URL(path, app.url), {
      method,
      headers: { Cookie: cookie, ...(contentType ? { "Content-Type": contentType } : {}) },
      body,
    });
    return { status: result.status, body: (await result.json().catch(() => undefined)) as any };
  };
  return {
    request: (method: string, path: string, body?: unknown) =>
      send(method, path, body === undefined ? undefined : JSON.stringify(body), body === undefined ? undefined : "application/json"),
    upload: (bytes: Uint8Array<ArrayBuffer>) => send("POST", "/api/images", bytes, "image/jpeg"),
  };
}

type Client = Awaited<ReturnType<typeof login>>;

const userClient = (name: string) => login({ email: `${name.toLowerCase()}@example.com`, name, given_name: name });

const sample = (overrides: Partial<QuizInput> = {}): QuizInput => ({
  title: "Djur",
  description: "Om djur",
  questions: [{ text: "Vilket djur säger mu?", answers: ["Ko", "Gris"], correctIndex: 0, timeLimitSeconds: 20 }],
  ...overrides,
});

describe("quizzes", () => {
  test("a user creates, reads, updates and deletes a quiz", async () => {
    const maja = await userClient("Maja");
    const created = await maja.request("POST", "/api/quizzes", sample());
    expect(created.status).toBe(201);
    expect(created.body.quiz).toMatchObject({ ...sample(), ownerName: "Maja", canEdit: true });
    const id = created.body.quiz.id;

    const updated = await maja.request("PUT", `/api/quizzes/${id}`, sample({ title: "  Fler djur " }));
    expect(updated.body.quiz.title).toBe("Fler djur");
    expect((await maja.request("GET", `/api/quizzes/${id}`)).body.quiz.title).toBe("Fler djur");

    expect((await maja.request("GET", "/api/quizzes")).body.quizzes).toEqual([
      expect.objectContaining({ id, title: "Fler djur", questionCount: 1, ownerName: "Maja", canEdit: true }),
    ]);

    expect((await maja.request("DELETE", `/api/quizzes/${id}`)).status).toBe(200);
    expect((await maja.request("GET", `/api/quizzes/${id}`)).status).toBe(404);
  });

  test("everyone sees and reads shared quizzes, but only the owner and the admin change them", async () => {
    const maja = await userClient("Maja");
    const olle = await userClient("Olle");
    const henrik = await login(admin);
    const id = (await maja.request("POST", "/api/quizzes", sample())).body.quiz.id;
    expect((await maja.request("PUT", `/api/quizzes/${id}/shared`, { shared: true })).status).toBe(200);

    expect((await olle.request("GET", "/api/quizzes")).body.quizzes).toEqual([expect.objectContaining({ id, canEdit: false })]);
    expect((await olle.request("GET", `/api/quizzes/${id}`)).body.quiz).toMatchObject({ title: "Djur", canEdit: false });
    expect((await olle.request("PUT", `/api/quizzes/${id}`, sample({ title: "Kapat" }))).status).toBe(403);
    expect((await olle.request("DELETE", `/api/quizzes/${id}`)).status).toBe(403);

    expect((await henrik.request("PUT", `/api/quizzes/${id}`, sample({ title: "Rättat" }))).status).toBe(200);
    // Editing does not take the quiz from its owner.
    expect((await maja.request("GET", `/api/quizzes/${id}`)).body.quiz).toMatchObject({ title: "Rättat", ownerName: "Maja", canEdit: true });
    expect((await henrik.request("DELETE", `/api/quizzes/${id}`)).status).toBe(200);
  });

  test("invalid quizzes are refused; a quiz without questions may be saved", async () => {
    const { request } = await login(admin);
    const question = sample().questions[0]!;
    const invalid = [
      sample({ title: " " }),
      sample({ questions: [{ ...question, text: "" }] }),
      sample({ questions: [{ ...question, answers: ["Bara en"] }] }),
      sample({ questions: [{ ...question, answers: ["1", "2", "3", "4", "5"] }] }),
      sample({ questions: [{ ...question, answers: ["Ko", " "] }] }),
      sample({ questions: [{ ...question, correctIndex: 2 }] }),
      sample({ questions: [{ ...question, timeLimitSeconds: 15 }] }),
      sample({ questions: [{ ...question, imageId: "../../etc/passwd" }] }),
    ];
    for (const quiz of invalid) {
      expect(await request("POST", "/api/quizzes", quiz)).toMatchObject({ status: 400, body: { error: "quiz-invalid" } });
    }
    expect((await request("POST", "/api/quizzes", sample({ questions: [] }))).status).toBe(201);
  });

  test("quizzes require a login", async () => {
    const response = await fetch(new URL("/api/quizzes", app.url));
    expect(response.status).toBe(401);
  });
});

describe("private and shared quizzes", () => {
  const list = async (client: Client) => (await client.request("GET", "/api/quizzes")).body.quizzes;
  const share = (client: Client, id: number, shared: unknown) => client.request("PUT", `/api/quizzes/${id}/shared`, { shared });
  const create = async (client: Client, overrides: Partial<QuizInput> = {}) =>
    (await client.request("POST", "/api/quizzes", sample(overrides))).body.quiz.id as number;
  const notFound = { status: 404, body: { error: "not-found" } };

  test("a new quiz is private: only its owner and the admin see it", async () => {
    const maja = await userClient("Maja");
    const olle = await userClient("Olle");
    const henrik = await login(admin);
    const id = await create(maja);

    expect(await list(maja)).toEqual([expect.objectContaining({ id, shared: false, own: true })]);
    expect(await list(henrik)).toEqual([expect.objectContaining({ id, shared: false, own: false, canEdit: true })]);
    expect(await list(olle)).toEqual([]);
    expect(await olle.request("GET", `/api/quizzes/${id}`)).toMatchObject(notFound);
    expect(await olle.request("GET", `/api/quizzes/${id}/export`)).toMatchObject(notFound);
    expect(await olle.request("PUT", `/api/quizzes/${id}`, sample())).toMatchObject(notFound);
    expect(await olle.request("DELETE", `/api/quizzes/${id}`)).toMatchObject(notFound);
    expect(await share(olle, id, true)).toMatchObject(notFound);
    expect(await olle.request("POST", "/api/games", { quizId: id })).toMatchObject(notFound);
    expect((await henrik.request("GET", `/api/quizzes/${id}/export`)).status).toBe(200);
  });

  test("the owner shares a quiz and makes it private again", async () => {
    const maja = await userClient("Maja");
    const olle = await userClient("Olle");
    const id = await create(maja);

    expect((await share(maja, id, true)).status).toBe(200);
    expect(await list(olle)).toEqual([expect.objectContaining({ id, shared: true, own: false, canEdit: false })]);
    expect((await olle.request("POST", "/api/games", { quizId: id })).status).toBe(201);
    expect((await share(olle, id, false)).status).toBe(403);

    expect((await share(maja, id, false)).status).toBe(200);
    expect(await list(olle)).toEqual([]);
  });

  test("the admin can stop another's sharing but not share what its creator kept private", async () => {
    const maja = await userClient("Maja");
    const henrik = await login(admin);
    const id = await create(maja);
    expect((await share(henrik, id, true)).status).toBe(403);

    await share(maja, id, true);
    expect((await share(henrik, id, false)).status).toBe(200);
    expect((await share(henrik, id, true)).status).toBe(403);

    const own = await create(henrik);
    expect((await share(henrik, own, true)).status).toBe(200);
    expect((await share(henrik, own, false)).status).toBe(200);
  });

  test("sharing needs a yes or a no", async () => {
    const maja = await userClient("Maja");
    const id = await create(maja);
    expect(await share(maja, id, "yes")).toMatchObject({ status: 400, body: { error: "bad-request" } });
  });

  test("saving a quiz leaves its sharing as it was", async () => {
    const maja = await userClient("Maja");
    const id = await create(maja);
    await share(maja, id, true);
    await maja.request("PUT", `/api/quizzes/${id}`, { ...sample(), shared: false });
    expect(await list(maja)).toEqual([expect.objectContaining({ shared: true })]);
  });

  test("an imported quiz is private", async () => {
    const maja = await userClient("Maja");
    const olle = await userClient("Olle");
    await maja.request("POST", "/api/quizzes/import", { format: "kohaat-quiz", version: 1, shared: true, ...sample() });
    expect(await list(maja)).toEqual([expect.objectContaining({ shared: false })]);
    expect(await list(olle)).toEqual([]);
  });

  test("a game in progress keeps its quiz when it is made private", async () => {
    const maja = await userClient("Maja");
    const olle = await userClient("Olle");
    const id = await create(maja);
    await share(maja, id, true);
    const { pin } = (await olle.request("POST", "/api/games", { quizId: id })).body;
    await share(maja, id, false);
    expect((await olle.request("GET", `/api/games/${pin}`)).body).toEqual({ quizTitle: "Djur", isHost: true });
  });

  test("quizzes are listed in Swedish A–Ö order", async () => {
    const maja = await userClient("Maja");
    for (const title of ["Örter", "ängar", "Zebror", "Åar", "bin"]) await create(maja, { title });
    expect((await list(maja)).map((quiz: any) => quiz.title)).toEqual(["bin", "Zebror", "Åar", "ängar", "Örter"]);
  });
});

describe("images", () => {
  test("an uploaded image is served to anyone, immutably cached", async () => {
    const { upload } = await login(admin);
    const uploaded = await upload(jpeg);
    expect(uploaded.status).toBe(201);
    const response = await fetch(new URL(`/api/images/${uploaded.body.imageId}`, app.url));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("Cache-Control")).toContain("immutable");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg);
  });

  test("uploads must be JPEG, within the size limit, and from a logged-in user", async () => {
    const { upload } = await login(admin);
    expect(await upload(new TextEncoder().encode("<svg onload=alert(1)>"))).toMatchObject({ status: 400, body: { error: "image-invalid" } });
    const tooLarge = new Uint8Array(2 * 1024 * 1024 + 1);
    tooLarge.set(jpeg);
    expect(await upload(tooLarge)).toMatchObject({ status: 413, body: { error: "image-too-large" } });
    const anonymous = await fetch(new URL("/api/images", app.url), { method: "POST", body: jpeg });
    expect(anonymous.status).toBe(401);
  });

  test("unknown and malformed image ids are 404", async () => {
    for (const id of ["0".repeat(32), "..%2Fkohaat.sqlite", "abc"]) {
      expect((await fetch(new URL(`/api/images/${id}`, app.url))).status).toBe(404);
    }
  });

  test("at startup, old images no quiz refers to are removed; used and recent ones stay", async () => {
    const { request, upload } = await login(admin);
    const used = (await upload(jpeg)).body.imageId as string;
    const question = { ...sample().questions[0]!, imageId: used };
    await request("POST", "/api/quizzes", sample({ questions: [question] }));

    const imageDir = join(dataDir, "images");
    const longAgo = new Date(clock - 25 * 60 * 60 * 1000);
    const orphan = "a".repeat(32);
    const recent = "b".repeat(32);
    writeFileSync(join(imageDir, `${orphan}.jpg`), jpeg);
    writeFileSync(join(imageDir, `${recent}.jpg`), jpeg);
    utimesSync(join(imageDir, `${orphan}.jpg`), longAgo, longAgo);
    utimesSync(join(imageDir, `${used}.jpg`), longAgo, longAgo);

    await app.stop();
    app = await start();
    expect(readdirSync(imageDir).sort()).toEqual([`${used}.jpg`, `${recent}.jpg`].sort());
  });
});

describe("export and import", () => {
  test("an exported quiz imports as a new quiz owned by the importer, images included", async () => {
    const maja = await userClient("Maja");
    const olle = await userClient("Olle");
    const imageId = (await maja.upload(jpeg)).body.imageId as string;
    const questions = [{ ...sample().questions[0]!, imageId }, { ...sample().questions[0]!, text: "Utan bild?" }];
    const id = (await maja.request("POST", "/api/quizzes", sample({ questions }))).body.quiz.id;
    await maja.request("PUT", `/api/quizzes/${id}/shared`, { shared: true });

    const exported = (await maja.request("GET", `/api/quizzes/${id}/export`)).body;
    expect(exported).toMatchObject({ format: "kohaat-quiz", version: 1, title: "Djur" });
    expect(exported.questions[0].image).toBe(Buffer.from(jpeg).toString("base64"));
    expect(exported.questions[0].imageId).toBeUndefined();
    expect(exported.questions[1].image).toBeUndefined();

    const imported = await olle.request("POST", "/api/quizzes/import", exported);
    expect(imported.status).toBe(201);
    const quiz = imported.body.quiz;
    expect(quiz).toMatchObject({ title: "Djur", description: "Om djur", ownerName: "Olle", canEdit: true });
    expect(quiz.id).not.toBe(id);
    // The copy has its own image, so deleting one quiz cannot break the other.
    expect(quiz.questions[0].imageId).not.toBe(imageId);
    const copy = await fetch(new URL(`/api/images/${quiz.questions[0].imageId}`, app.url));
    expect(new Uint8Array(await copy.arrayBuffer())).toEqual(jpeg);
    expect(quiz.questions[1].imageId).toBeUndefined();
  });

  test("files that are not valid exports are refused and leave no images behind", async () => {
    const { request } = await login(admin);
    const valid = { format: "kohaat-quiz", version: 1, ...sample() };
    const goodImage = Buffer.from(jpeg).toString("base64");
    const question = sample().questions[0]!;
    const invalid = [
      { ...valid, format: "something-else" },
      { ...valid, version: 2 },
      { ...valid, title: "" },
      { ...valid, questions: "nope" },
      { ...valid, questions: [{ ...question, image: goodImage }, { ...question, image: "bm90IGEganBlZw==" }] },
      { ...valid, questions: [{ ...question, image: goodImage }, { ...question, text: "" }] },
    ];
    for (const file of invalid) {
      expect(await request("POST", "/api/quizzes/import", file)).toMatchObject({ status: 400, body: { error: "import-invalid" } });
    }
    expect((await request("GET", "/api/quizzes")).body.quizzes).toEqual([]);
    expect(readdirSync(join(dataDir, "images"))).toEqual([]);
  });
});

describe("saving over a change made elsewhere", () => {
  test("a save that names the version it saw is refused once the content has changed", async () => {
    const maja = await userClient("Maja");
    const { quiz } = (await maja.request("POST", "/api/quizzes", sample())).body;
    const path = `/api/quizzes/${quiz.id}`;

    const first = await maja.request("PUT", path, { ...sample({ title: "Ett" }), version: quiz.version });
    expect(first.status).toBe(200);
    expect(first.body.quiz.version).not.toBe(quiz.version);

    const stale = await maja.request("PUT", path, { ...sample({ title: "Två" }), version: quiz.version });
    expect(stale.status).toBe(409);
    expect(stale.body).toEqual({ error: "quiz-changed" });
    expect((await maja.request("GET", path)).body.quiz.title).toBe("Ett");

    // Without a version it is saved over.
    expect((await maja.request("PUT", path, sample({ title: "Två" }))).status).toBe(200);
  });

  test("sharing is not a change to the content", async () => {
    const maja = await userClient("Maja");
    const { quiz } = (await maja.request("POST", "/api/quizzes", sample())).body;
    await maja.request("PUT", `/api/quizzes/${quiz.id}/shared`, { shared: true });
    expect((await maja.request("PUT", `/api/quizzes/${quiz.id}`, { ...sample(), version: quiz.version })).status).toBe(200);
  });

  test("a deleted quiz's number is not given to the next one, so a save of it finds nothing", async () => {
    const maja = await userClient("Maja");
    const { quiz: old } = (await maja.request("POST", "/api/quizzes", sample())).body;
    await maja.request("DELETE", `/api/quizzes/${old.id}`);
    const { quiz: next } = (await maja.request("POST", "/api/quizzes", sample({ title: "Nytt" }))).body;
    expect(next.id).not.toBe(old.id);

    // "Spara", and what "Spara ändå" sends: no version.
    for (const body of [{ ...sample(), version: old.version }, sample()]) {
      const saved = await maja.request("PUT", `/api/quizzes/${old.id}`, body);
      expect(saved).toMatchObject({ status: 404, body: { error: "not-found" } });
    }
    expect((await maja.request("GET", `/api/quizzes/${next.id}`)).body.quiz).toMatchObject({ title: "Nytt" });
  });

  test.each(["deleted", "changed"])("a picture dropped when the quiz was %s is kept for a day from then", async (how) => {
    const maja = await userClient("Maja");
    const imageId = (await maja.upload(jpeg)).body.imageId;
    const pictured = sample({ questions: [{ ...sample().questions[0]!, imageId }] });
    const { quiz } = (await maja.request("POST", "/api/quizzes", pictured)).body;
    const longAgo = new Date(clock - 3 * 24 * 60 * 60 * 1000);
    utimesSync(join(dataDir, "images", `${imageId}.jpg`), longAgo, longAgo);

    if (how === "deleted") await maja.request("DELETE", `/api/quizzes/${quiz.id}`);
    else await maja.request("PUT", `/api/quizzes/${quiz.id}`, sample());
    await app.stop();
    app = await start();

    expect(readdirSync(join(dataDir, "images"))).toEqual([`${imageId}.jpg`]);
  });
});
