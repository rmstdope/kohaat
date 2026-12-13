import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { QuizInput } from "../shared/quiz";
import { type App, startApp } from "./app";

const admin = { username: "Henrik", password: "admin-password" };
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
let dataDir: string;
let app: App;
let clock: number;

const start = () => startApp({ port: 0, dataDir, revision: "test", admin, now: () => clock });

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
async function login(credentials: { username: string; password: string }) {
  const response = await fetch(new URL("/api/login", app.url), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers.get("Set-Cookie")!.split(";")[0]!;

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

async function userClient(username: string) {
  const adminClient = await login(admin);
  const created = await adminClient.request("POST", "/api/users", { username, password: `${username}-password` });
  expect(created.status).toBe(201);
  return login({ username, password: `${username}-password` });
}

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

  test("everyone sees and reads all quizzes, but only the owner and the admin change them", async () => {
    const maja = await userClient("Maja");
    const olle = await userClient("Olle");
    const henrik = await login(admin);
    const id = (await maja.request("POST", "/api/quizzes", sample())).body.quiz.id;

    expect((await olle.request("GET", "/api/quizzes")).body.quizzes).toEqual([expect.objectContaining({ id, canEdit: false })]);
    expect((await olle.request("GET", `/api/quizzes/${id}`)).body.quiz).toMatchObject({ title: "Djur", canEdit: false });
    expect((await olle.request("PUT", `/api/quizzes/${id}`, sample({ title: "Kapat" }))).status).toBe(403);
    expect((await olle.request("DELETE", `/api/quizzes/${id}`)).status).toBe(403);

    expect((await henrik.request("PUT", `/api/quizzes/${id}`, sample({ title: "Rättat" }))).status).toBe(200);
    // Editing does not take the quiz from its owner.
    expect((await maja.request("GET", `/api/quizzes/${id}`)).body.quiz).toMatchObject({ title: "Rättat", ownerName: "Maja", canEdit: true });
    expect((await henrik.request("DELETE", `/api/quizzes/${id}`)).status).toBe(200);
  });

  test("a quiz survives its owner's account being deleted", async () => {
    const maja = await userClient("Maja");
    const henrik = await login(admin);
    const id = (await maja.request("POST", "/api/quizzes", sample())).body.quiz.id;
    const users = (await henrik.request("GET", "/api/users")).body.users;
    await henrik.request("DELETE", `/api/users/${users.find((user: any) => user.username === "Maja").id}`);
    expect((await henrik.request("GET", `/api/quizzes/${id}`)).body.quiz).toMatchObject({ ownerName: null, canEdit: true });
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
