import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act } from "react";
import type { Root } from "react-dom/client";
import type { Quiz } from "../../shared/quiz";
import { texts } from "../texts";

// Where the focus is and what the keys do need a DOM and the whole app. The DOM is taken away
// again afterwards: the server's tests need Bun's own fetch and Response.
let root: Root | undefined;

const PICTURE = "0123456789abcdef0123456789abcdef";
const quiz = (id: number, title: string, version: string): Quiz => ({
  id,
  title,
  description: "",
  questions: [{ text: "Vad?", answers: ["Ett", "Två"], correctIndex: 0, timeLimitSeconds: 20, imageId: PICTURE }],
  ownerName: "Karin",
  canEdit: true,
  updatedAt: "2026-12-26 12:00:00",
  version,
});

/** What the pretend server holds. */
let server: {
  stored: Quiz;
  /** Quiz 7 has been deleted elsewhere. */
  gone: boolean;
  /** Requests, as "METHOD path", that answer with an error. */
  failing: string[];
  sent: { request: string; body: Record<string, unknown> }[];
};

beforeAll(() => {
  GlobalRegistrator.register({ url: "http://localhost/" });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const path = String(input);
    const method = init?.method ?? "GET";
    const request = `${method} ${path}`;
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (init?.body) server.sent.push({ request, body });
    if (server.failing.includes(request)) return Response.json({}, { status: 500 });
    if (path === "/api/me") return Response.json({ user: { id: 1, name: "Karin", isAdmin: false }, emailLogin: true });
    if (path === "/api/status") return Response.json({ revision: "test", starts: 1 });
    if (request === "POST /api/quizzes") {
      server.stored = { ...server.stored, ...(body as unknown as Quiz), id: 8, version: "v-new" };
      return Response.json({ quiz: server.stored }, { status: 201 });
    }
    if (path === "/api/quizzes/8") return Response.json({ quiz: server.stored });
    if (path === "/api/quizzes/7") {
      if (server.gone) return Response.json({ error: "not-found" }, { status: 404 });
      if (method === "GET") return Response.json({ quiz: server.stored });
      if (body.version !== undefined && body.version !== server.stored.version) {
        return Response.json({ error: "quiz-changed" }, { status: 409 });
      }
      server.stored = { ...server.stored, ...(body as unknown as Quiz), version: `${server.stored.version}+` };
      return Response.json({ quiz: server.stored });
    }
    return Response.json({});
  }) as typeof fetch;
});

beforeEach(() => {
  server = { stored: quiz(7, "Julafton", "v1"), gone: false, failing: [], sent: [] };
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
});

afterAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
  await GlobalRegistrator.unregister();
});

const words = texts.editor;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

/** The editor of quiz 7, with something written in the title. */
async function editing(title = "Mitt julquiz") {
  const { createRoot } = await import("react-dom/client");
  const { App } = await import("../App");
  window.history.replaceState(null, "", "/quizzes/7");
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(<App />));
  await settle();
  await write(title);
}

async function write(title: string) {
  const input = document.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!.call(input, title);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}

const buttons = () => [...document.querySelectorAll<HTMLButtonElement>(".savebar button")];
const offered = () => buttons().map((button) => button.textContent);
const bar = () => document.querySelector(".savebar span")!;
const said = () => bar().textContent;
const title = () => document.querySelector("input")!.value;
const focused = () => document.activeElement?.textContent;
const saves = () => server.sent.filter((sent) => !sent.request.startsWith("GET"));

async function press(label: string) {
  const button = buttons().find((found) => found.textContent === label);
  if (!button) throw new Error(`no "${label}": ${offered()}`);
  await act(async () => button.click());
  await settle();
}

async function escape() {
  await act(async () => void window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" })));
  await settle();
}

const changedElsewhere = () => {
  server.stored = quiz(7, "Assistentens quiz", "v2");
};

test("saving sends the version that was read, and the next save the one it got", async () => {
  await editing();
  await press(words.save);
  await write("Igen");
  await press(words.save);
  expect(saves().map((sent) => sent.body.version)).toEqual(["v1", "v1+"]);
  expect(said()).toBe(words.saved);
});

describe("changed in both places", () => {
  const ask = async () => {
    await editing();
    changedElsewhere();
    await press(words.save);
  };

  test("the bar asks, read out, with the focus on taking the new one", async () => {
    await ask();
    expect(said()).toBe(
      "Quizet har ändrats på ett annat ställe sedan du öppnade det. Om du sparar försvinner de ändringarna. Om du hämtar det nya försvinner det du har skrivit här.",
    );
    expect(bar().getAttribute("role")).toBe("alert");
    expect(offered()).toEqual(["Hämta det nya", "Spara ändå"]);
    expect(focused()).toBe("Hämta det nya");
    expect(server.stored.title).toBe("Assistentens quiz");
  });

  test("Escape takes the question away, saves nothing, and \"Spara\" asks again", async () => {
    await ask();
    await escape();
    expect(offered()).toEqual(["Spara"]);
    expect(focused()).toBe("Spara");
    expect(title()).toBe("Mitt julquiz");
    expect(server.stored.title).toBe("Assistentens quiz");
    await press(words.save);
    expect(offered()).toEqual(["Hämta det nya", "Spara ändå"]);
  });

  test("\"Hämta det nya\" replaces what is on the screen", async () => {
    await ask();
    await press(words.takeNew);
    expect(title()).toBe("Assistentens quiz");
    expect(said()).toBe(words.saved);
    await write("Efter");
    await press(words.save);
    expect(server.stored.title).toBe("Efter");
  });

  test("\"Spara ändå\" saves what is on the screen over it", async () => {
    await ask();
    await press(words.saveAnyway);
    expect(server.stored.title).toBe("Mitt julquiz");
    expect(said()).toBe(words.saved);
  });

  test("\"Spara ändå\" with something that may not be saved says what, with the focus on \"Spara\"", async () => {
    await ask();
    await write("");
    await press(words.saveAnyway);
    expect(said()).toBe(words.problems.title);
    expect(offered()).toEqual(["Spara"]);
    expect(focused()).toBe("Spara");
  });

  test.each([
    ["Hämta det nya", "GET /api/quizzes/7"],
    ["Spara ändå", "PUT /api/quizzes/7"],
  ])("\"%s\" that cannot be done leaves what is written", async (label, request) => {
    await ask();
    server.failing = [request];
    await press(label);
    expect(said()).toBe(texts.unknownError);
    expect(offered()).toEqual(["Spara"]);
    expect(focused()).toBe("Spara");
    expect(title()).toBe("Mitt julquiz");
  });
});

describe("deleted while open", () => {
  const ask = async () => {
    await editing();
    server.gone = true;
    await press(words.save);
  };

  test("the bar says so, with the focus on saving it as a new quiz", async () => {
    await ask();
    expect(said()).toBe("Quizet har tagits bort på ett annat ställe. Det du har skrivit finns bara här.");
    expect(bar().getAttribute("role")).toBe("alert");
    expect(offered()).toEqual(["Spara som nytt quiz"]);
    expect(focused()).toBe("Spara som nytt quiz");
    await escape();
    expect(offered()).toEqual(["Spara"]);
    expect(focused()).toBe("Spara");
  });

  test("\"Spara som nytt quiz\" makes a new one, pictures included, and goes on with that one", async () => {
    await ask();
    await press(words.saveAsNew);
    expect(saves().at(-1)).toMatchObject({
      request: "POST /api/quizzes",
      body: { title: "Mitt julquiz", questions: [{ text: "Vad?", imageId: PICTURE }] },
    });
    expect(window.location.pathname).toBe("/quizzes/8");
    expect(said()).toBe(words.saved);
    await write("Vidare");
    await press(words.save);
    expect(saves().at(-1)).toMatchObject({ request: "PUT /api/quizzes/8", body: { version: "v-new" } });
  });

  test("when that fails it is said, and the button stays", async () => {
    await ask();
    server.failing = ["POST /api/quizzes"];
    await press(words.saveAsNew);
    expect(said()).toBe(texts.unknownError);
    expect(offered()).toEqual(["Spara som nytt quiz"]);
    expect(focused()).toBe("Spara som nytt quiz");
  });
});
