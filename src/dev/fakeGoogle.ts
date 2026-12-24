/**
 * A stand-in for Google's login, for tests and for running Kohaat on one's own
 * machine. It lets anyone be anyone, so it listens on this machine only, sends
 * people back to this machine only, and the server ignores it in production.
 */
import { challengeFor } from "../server/google";

export interface FakeGoogle {
  authUrl: string;
  tokenUrl: string;
  stop(): Promise<void>;
}

/** What the "code" carries to the token endpoint, so nothing is kept in memory. */
interface Grant {
  challenge: string;
  clientId: string;
  claims: Record<string, string>;
}

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "0.0.0.0", "[::1]"];

const escape = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function authorize(url: URL): Response {
  const params = url.searchParams;
  const redirect = URL.parse(params.get("redirect_uri") ?? "");
  if (!redirect || !LOCAL_HOSTS.includes(redirect.hostname)) return new Response("Bad redirect_uri", { status: 400 });

  const claims: Record<string, string> = {};
  for (const [key, value] of params) if (key.startsWith("claim.")) claims[key.slice("claim.".length)] = value;

  if (claims.email === undefined) return chooser(params);

  const grant: Grant = {
    challenge: params.get("code_challenge") ?? "",
    clientId: params.get("client_id") ?? "",
    // One address is one account, unless a test says otherwise.
    claims: { sub: claims.email.toLowerCase(), ...claims },
  };
  redirect.searchParams.set("code", Buffer.from(JSON.stringify(grant)).toString("base64url"));
  redirect.searchParams.set("state", params.get("state") ?? "");
  return Response.redirect(redirect.toString(), 302);
}

function chooser(params: URLSearchParams): Response {
  const kept = [...params].map(([key, value]) => `<input type="hidden" name="${escape(key)}" value="${escape(value)}">`);
  const cancel = new URL(params.get("redirect_uri")!);
  cancel.searchParams.set("error", "access_denied");
  cancel.searchParams.set("state", params.get("state") ?? "");
  const html = `<!doctype html><meta charset="utf-8"><title>Stand-in for Google</title>
<h1>Stand-in for Google</h1>
<form>${kept.join("")}
<p><label>Address <input name="claim.email" type="email" value="admin@example.com" required></label></p>
<p><label>Full name <input name="claim.name" value="Sam Berg"></label></p>
<p><label>First name <input name="claim.given_name" value="Sam"></label></p>
<p><button>Log in</button> <a href="${escape(cancel.toString())}">Cancel</a></p>
</form>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

async function token(request: Request): Promise<Response> {
  const form = new URLSearchParams(await request.text());
  let grant: Grant;
  try {
    grant = JSON.parse(Buffer.from(form.get("code") ?? "", "base64url").toString()) as Grant;
  } catch {
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  }
  if (challengeFor(form.get("code_verifier") ?? "") !== grant.challenge) {
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  }
  const { email_verified = "true", exp, ...claims } = grant.claims;
  const payload = {
    iss: "https://accounts.google.com",
    aud: grant.clientId,
    ...claims,
    exp: exp === undefined ? Math.floor(Date.now() / 1000) + 100 * 365 * 24 * 3600 : Number(exp),
    email_verified: email_verified === "true",
  };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return Response.json({ id_token: `${encode({ alg: "none" })}.${encode(payload)}.` });
}

export function startFakeGoogle(port: number): FakeGoogle {
  const server = Bun.serve({
    port,
    hostname: "127.0.0.1",
    fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/auth") return authorize(url);
      if (url.pathname === "/token" && request.method === "POST") return token(request);
      return new Response("Not found", { status: 404 });
    },
  });
  const origin = `http://127.0.0.1:${server.port}`;
  return { authUrl: `${origin}/auth`, tokenUrl: `${origin}/token`, stop: () => server.stop(true) };
}

/** Where the stand-in listens when run by itself; an empty value counts as unset, as the server has it. */
export const standInUrl = (value: string | undefined) => new URL(value || "http://127.0.0.1:8790");

if (import.meta.main) {
  const url = standInUrl(process.env.GOOGLE_FAKE_URL);
  startFakeGoogle(Number(url.port || 8790));
  console.log(`Stand-in for Google listening on ${url.origin}`);
}
