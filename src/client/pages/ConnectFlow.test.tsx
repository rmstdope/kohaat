import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act } from "react";
import type { Root } from "react-dom/client";
import { texts } from "../texts";

// Where one ends up and where the focus is need a DOM and the whole app. The DOM is taken away
// again afterwards: the server's tests need Bun's own fetch and Response.
let root: Root | undefined;

/** What the pretend server holds. */
let server: {
  loggedIn: boolean;
  /** The paths that answer with an error. */
  failing: string[];
  assistants: { id: number; name: string; connectedAt: number; lastUsedAt: number | null; canChange: boolean }[];
  posted: { path: string; body: unknown }[];
  /** Who another tab has logged in as since the page was drawn. */
  switchedTo?: string;
};

beforeAll(() => {
  GlobalRegistrator.register({ url: "http://localhost/" });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const path = String(input);
    const method = init?.method ?? "GET";
    if (init?.body) server.posted.push({ path, body: JSON.parse(String(init.body)) });
    if (server.failing.includes(path)) return Response.json({}, { status: 500 });
    if (path === "/api/connect/t/allow" && server.switchedTo) return Response.json({ error: "account-changed" }, { status: 409 });
    const user = server.loggedIn ? { id: 1, name: "Karin", isAdmin: false } : null;
    if (path === "/api/me") return Response.json({ user, emailLogin: true });
    if (path === "/api/logout") server.loggedIn = false;
    if (path === "/api/status") return Response.json({ revision: "test", starts: 1 });
    if (path === "/api/connect/t") {
      const account = user && { name: "Karin", email: server.switchedTo ?? "karin@example.com" };
      return Response.json({ name: "ChatGPT", destination: "chatgpt.com", account });
    }
    if (path === "/api/account") {
      return Response.json({ name: "Karin", email: "karin@example.com", isAdmin: false, hasPassword: true, quizCount: 0, sharedCount: 0 });
    }
    if (path === "/api/account/assistants") return Response.json({ assistants: server.assistants });
    if (method === "DELETE") server.assistants = server.assistants.filter((a) => !path.endsWith(`/${a.id}`));
    return Response.json(path === "/api/quizzes" ? { quizzes: [] } : {});
  }) as typeof fetch;
});

beforeEach(() => {
  server = { loggedIn: true, failing: [], assistants: [], posted: [] };
  window.sessionStorage.clear();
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

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

/** Loads the app at an address, as a browser arriving there does. */
async function visit(path: string) {
  const { createRoot } = await import("react-dom/client");
  const { App } = await import("../App");
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
  window.history.replaceState(null, "", path);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(<App />));
  await settle();
}

const button = (label: string) => {
  const found = [...document.querySelectorAll<HTMLElement>("button, a")].find((element) => element.textContent === label);
  if (!found) throw new Error(`no "${label}": ${document.body.textContent}`);
  return found;
};
async function press(label: string) {
  await act(async () => button(label).click());
  await settle();
}
const focused = () => document.activeElement?.textContent;
const focusKey = () => document.activeElement?.getAttribute("data-focus");
const shown = () => document.body.textContent ?? "";
const loginLine = texts.connect.login("ChatGPT");

describe("logging in on the way", () => {
  test("not logged in: the login page says why, and every way in ends on the page that asks", async () => {
    server.loggedIn = false;
    await visit("/connect/t");
    expect(window.location.pathname).toBe("/login");
    expect(shown()).toContain(loginLine);

    // Logged in, at Google or with a mailed code, one arrives at the quizzes.
    server.loggedIn = true;
    await visit("/quizzes");
    expect(window.location.pathname).toBe("/connect/t");
    expect(shown()).toContain(texts.connect.title("ChatGPT"));
    expect(focused()).toBe(texts.connect.allow);

    await visit("/quizzes");
    expect(window.location.pathname).toBe("/quizzes");
  });

  test("going to the start page gives it up", async () => {
    server.loggedIn = false;
    await visit("/connect/t");
    await visit("/");
    await visit("/login");
    expect(shown()).not.toContain(loginLine);
  });

  test("\"Byt konto\" logs out and shows the login page with the line", async () => {
    await visit("/connect/t");
    await press(texts.connect.switchAccount);
    expect(window.location.pathname).toBe("/login");
    expect(shown()).toContain(loginLine);
  });
});

describe("the page that asks, after a failure", () => {
  test.each([
    ["allow", texts.connect.allow, "/api/connect/t/allow"],
    ["deny", texts.connect.cancel, "/api/connect/t/deny"],
    ["another account", texts.connect.switchAccount, "/api/logout"],
  ])("%s: the focus is on the button that was pressed", async (_, label, path) => {
    server.failing = [path];
    await visit("/connect/t");
    await press(label);
    expect(shown()).toContain(texts.unknownError);
    expect(focused()).toBe(label);
  });

  test("\"Tillåt\" says which account was shown", async () => {
    server.failing = ["/api/connect/t/allow"];
    await visit("/connect/t");
    await press(texts.connect.allow);
    expect(server.posted).toContainEqual({ path: "/api/connect/t/allow", body: { account: "karin@example.com" } });
  });

  test("another account logged in meanwhile is shown, and can then be connected", async () => {
    await visit("/connect/t");
    server.switchedTo = "anna@example.com";
    await press(texts.connect.allow);
    expect(shown()).toContain("anna@example.com");
    await press(texts.connect.allow);
    expect(server.posted.at(-1)).toEqual({ path: "/api/connect/t/allow", body: { account: "anna@example.com" } });
  });

  test("when it cannot be read there is a way out", async () => {
    server.failing = ["/api/connect/t"];
    await visit("/connect/t");
    expect(shown()).toContain(texts.unknownError);
    await press(texts.connect.toStart);
    expect(window.location.pathname).toBe("/");
  });
});

describe("the focus on \"Mitt konto\"", () => {
  const two = () => [
    { id: 2, name: "ChatGPT", connectedAt: 2, lastUsedAt: null, canChange: true },
    { id: 1, name: "Claude", connectedAt: 1, lastUsedAt: null, canChange: true },
  ];
  const words = texts.account.assistants;

  test("opening with nothing connected, and closing", async () => {
    await visit("/account");
    await press(words.connect);
    expect(focusKey()).toBe("copy");
    await press(words.close);
    expect(focusKey()).toBe("assistants-button");
  });

  test("opening, one more, and disconnecting down to none", async () => {
    server.assistants = two();
    await visit("/account");
    await press(words.show);
    expect(focusKey()).toBe("cut-2");
    await press(words.more);
    expect(focusKey()).toBe("copy");
    await press(words.disconnect);
    expect(focusKey()).toBe("cut-1");
    await press(words.disconnect);
    expect(focusKey()).toBe("assistants-button");
    expect(shown()).toContain(words.disconnected("Claude", true));
  });

  test("one that could not be disconnected", async () => {
    server.assistants = two();
    server.failing = ["/api/account/assistants/2"];
    await visit("/account");
    await press(words.show);
    await press(words.disconnect);
    expect(focusKey()).toBe("cut-2");
    expect(shown()).toContain(texts.unknownError);
    expect(shown()).toContain("ChatGPT");
  });
});
