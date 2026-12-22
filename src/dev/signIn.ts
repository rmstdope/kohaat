/** For tests: an application that logs in through the stand-in for Google, and a browser to do it with. */
import type { GoogleConfig } from "../server/google";
import { startFakeGoogle } from "./fakeGoogle";

/** One stand-in serves every test in a process. */
const fake = startFakeGoogle(0);

export const testGoogle: GoogleConfig = {
  clientId: "kohaat-test",
  clientSecret: "test-secret",
  authUrl: fake.authUrl,
  tokenUrl: fake.tokenUrl,
};

export interface Person {
  email: string;
  name: string;
  given_name?: string;
  /** Google's id of the account; the address when left out. */
  sub?: string;
}

export const admin = { email: "sam.berg@example.com", name: "Sam Berg", given_name: "Sam" };
export const maja = { email: "maja.ek@example.com", name: "Maja Ek", given_name: "Maja" };

/** Keeps cookies between requests and leaves redirects for the caller to see. */
export class Browser {
  private readonly cookies = new Map<string, string>();

  constructor(
    private readonly appUrl: URL,
    private readonly address = "10.0.0.1",
  ) {}

  get cookie(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  async fetch(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Response> {
    const response = await fetch(new URL(path, this.appUrl), {
      method: init.method ?? "GET",
      redirect: "manual",
      headers: {
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(this.cookies.size > 0 ? { Cookie: this.cookie } : {}),
        "X-Forwarded-For": this.address,
        ...init.headers,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    for (const header of response.headers.getSetCookie()) {
      const [pair = ""] = header.split(";");
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator);
      if (header.includes("Max-Age=0")) this.cookies.delete(name);
      else this.cookies.set(name, pair.slice(separator + 1));
    }
    return response;
  }

  /** Presses the button, picks an account at Google and returns; gives back the last answer. */
  async logIn(person: Person): Promise<Response> {
    const start = await this.fetch("/api/auth/google");
    const google = start.headers.get("Location")!;
    if (google.startsWith("/")) return start;
    const chosen = new URL(google);
    for (const [key, value] of Object.entries(person)) chosen.searchParams.set(`claim.${key}`, value);
    const back = new URL((await fetch(chosen, { redirect: "manual" })).headers.get("Location")!);
    return this.fetch(back.pathname + back.search);
  }
}

export async function loggedIn(appUrl: URL, person: Person): Promise<Browser> {
  const browser = new Browser(appUrl);
  const response = await browser.logIn(person);
  const location = response.headers.get("Location");
  if (!location?.startsWith("/quizzes")) throw new Error(`Login ended at ${location}`);
  return browser;
}
