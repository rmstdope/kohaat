import { afterAll, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act } from "react";
import type { Root } from "react-dom/client";
import { texts } from "../texts";

// Which page one ends on depends on the order React draws in, so this needs a DOM and the whole app.
// The DOM is taken away again afterwards: the server's tests need Bun's own fetch and Response.
let root: Root;

beforeAll(async () => {
  GlobalRegistrator.register({ url: "http://localhost/account" });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

  let loggedIn = true;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const path = String(input);
    if (path === "/api/logout") loggedIn = false;
    const user = loggedIn ? { id: 1, name: "Karin", isAdmin: false } : null;
    const account = { name: "Karin", email: "karin@example.com", isAdmin: false, hasPassword: true, quizCount: 0, sharedCount: 0 };
    return Response.json(path === "/api/me" ? { user, emailLogin: true } : path === "/api/account" ? account : {});
  }) as typeof fetch;
});

afterAll(async () => {
  await act(async () => root.unmount());
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
  await GlobalRegistrator.unregister();
});

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

async function press(selector: string) {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`nothing matches ${selector}: ${document.body.textContent}`);
  await act(async () => element.click());
  await settle();
}

test("\"Logga ut och välj ett nytt\" leads to the forgotten password, with the address filled in", async () => {
  const { createRoot } = await import("react-dom/client");
  const { App } = await import("../App");
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(<App />));
  await settle();

  await press('[data-focus="password-button"]');
  await press(".account-forgot button");

  expect(window.location.pathname).toBe("/login/email/forgot");
  expect(document.querySelector("h2")?.textContent).toBe(texts.reset.forgot);
  expect(document.querySelector<HTMLInputElement>('input[type="email"]')?.value).toBe("karin@example.com");
});
