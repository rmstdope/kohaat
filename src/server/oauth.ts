/**
 * Letting an AI assistant in: the OAuth authorization server the MCP specification asks
 * for, for public clients with PKCE, and the two halves of the page that asks.
 *
 * Nothing is stored for a caller who is not logged in: a client id is its registration
 * written out, and a request waiting to be allowed travels signed in the page's address.
 */
import { timingSafeEqual } from "node:crypto";
import type { ConnectRequest, User } from "../shared/api";
import { type Accounts, newToken } from "./accounts";
import { ACCESS_LIFETIME_MS, type Connections, type Tokens } from "./connections";
import { HttpError, json, readJson, siteOrigin } from "./http";

/** How long the page that asks waits: long enough to make an account with a mailed code. */
const TICKET_LIFETIME_MS = 60 * 60 * 1000;
const MAX_FORM_BYTES = 16 * 1024;
const MAX_NAME_LENGTH = 100;
const MAX_REDIRECT_URIS = 10;
const MAX_URI_LENGTH = 2000;
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
/** Schemes that are no program to go back to. */
const NOT_A_PROGRAM = ["javascript:", "data:", "file:", "vbscript:", "about:", "blob:", "ws:", "wss:", "ftp:"];

export const MCP_PATH = "/mcp";
export const resourceMetadataPath = `/.well-known/oauth-protected-resource${MCP_PATH}`;

interface Client {
  name: string | null;
  redirectUris: string[];
}

interface Ticket {
  clientId: string;
  redirectUri: string;
  state: string | null;
  challenge: string;
  expiresAt: number;
  nonce: string;
}

function parseUri(value: unknown): URL | undefined {
  if (typeof value !== "string" || value.length > MAX_URI_LENGTH || value.includes("#")) return undefined;
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

/** A web page over TLS, or a program on the person's own computer. */
function isRedirectUri(value: unknown): value is string {
  const url = parseUri(value);
  if (!url) return false;
  if (url.protocol === "https:") return true;
  if (url.protocol === "http:") return LOOPBACK.includes(url.hostname);
  return !NOT_A_PROGRAM.includes(url.protocol);
}

/** As registered; a program listening on this computer may get another port each time. */
function sameRedirect(registered: string, asked: string): boolean {
  if (registered === asked) return true;
  const [one, other] = [parseUri(registered), parseUri(asked)];
  if (!one || !other || one.protocol !== "http:" || !LOOPBACK.includes(one.hostname)) return false;
  other.port = one.port;
  return one.href === other.href;
}

/** The name an assistant gives itself, fit to stand in a line of text. */
function clientName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
  return Array.from(clean).slice(0, MAX_NAME_LENGTH).join("").trim() || null;
}

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (value: string): unknown => {
  try {
    return JSON.parse(Buffer.from(value, "base64url").toString());
  } catch {
    return undefined;
  }
};

function readClient(clientId: string): Client | undefined {
  const value = decode(clientId) as { n?: unknown; r?: unknown } | null | undefined;
  if (!value || !Array.isArray(value.r) || !value.r.every(isRedirectUri)) return undefined;
  return { name: clientName(value.n), redirectUris: value.r };
}

const noStore = { "Cache-Control": "no-store" };
const oauthError = (error: string, status = 400) => Response.json({ error }, { status, headers: noStore });
const redirect = (location: string) => new Response(null, { status: 302, headers: { Location: location, ...noStore } });

/** The address the assistant gave, with what it is to be told. */
function backTo(ticket: Ticket, issuer: string, answer: Record<string, string>): string {
  const url = new URL(ticket.redirectUri);
  for (const [key, value] of Object.entries(answer)) url.searchParams.set(key, value);
  if (ticket.state !== null) url.searchParams.set("state", ticket.state);
  url.searchParams.set("iss", issuer);
  return url.href;
}

export interface OAuthContext {
  accounts: Accounts;
  connections: Connections;
  now: () => number;
}

export function createOAuth({ accounts, connections, now }: OAuthContext) {
  /** Signs the tickets; a restart ends those waiting. */
  const key = newToken();
  /** The tickets answered already, until they would have run out anyway. */
  const answered = new Map<string, number>();

  const signature = (payload: string) => new Bun.CryptoHasher("sha256", key).update(payload).digest("base64url");

  function sign(ticket: Ticket): string {
    const payload = encode(ticket);
    return `${payload}.${signature(payload)}`;
  }

  /** The ticket, if it is one of ours and still waiting. */
  function open(signed: string): Ticket {
    const [payload = "", given = ""] = signed.split(".");
    const [expected, actual] = [Buffer.from(signature(payload)), Buffer.from(given)];
    const ticket = expected.length === actual.length && timingSafeEqual(expected, actual) ? (decode(payload) as Ticket) : undefined;
    if (!ticket || ticket.expiresAt <= now() || answered.has(ticket.nonce)) throw new HttpError(404, "connect-late");
    return ticket;
  }

  function spend(ticket: Ticket): void {
    for (const [nonce, expiresAt] of answered) if (expiresAt <= now()) answered.delete(nonce);
    answered.set(ticket.nonce, ticket.expiresAt);
  }

  const isThisResource = (request: Request, resource: string | null) =>
    resource === null || resource.replace(/\/$/, "") === `${siteOrigin(request)}${MCP_PATH}`;

  async function register(request: Request): Promise<Response> {
    let body;
    try {
      body = await readJson(request, MAX_FORM_BYTES);
    } catch {
      return oauthError("invalid_client_metadata");
    }
    const uris = body.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > MAX_REDIRECT_URIS || !uris.every(isRedirectUri)) {
      return oauthError("invalid_redirect_uri");
    }
    const name = clientName(body.client_name);
    return Response.json(
      {
        client_id: encode({ n: name, r: uris }),
        ...(name === null ? {} : { client_name: name }),
        redirect_uris: uris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      { status: 201, headers: noStore },
    );
  }

  /** Where the assistant sends the person: on to the page that asks. */
  function authorize(request: Request): Response {
    const query = new URL(request.url).searchParams;
    const clientId = query.get("client_id") ?? "";
    const redirectUri = query.get("redirect_uri") ?? "";
    const challenge = query.get("code_challenge") ?? "";
    const client = readClient(clientId);
    const right =
      client?.redirectUris.some((registered) => sameRedirect(registered, redirectUri)) &&
      isRedirectUri(redirectUri) &&
      query.get("response_type") === "code" &&
      /^[\w-]{43}$/.test(challenge) &&
      query.get("code_challenge_method") === "S256" &&
      isThisResource(request, query.get("resource"));
    // Nobody is sent anywhere with a link that is wrong.
    if (!right) return redirect("/connect?error=link");
    const state = query.get("state");
    const ticket = { clientId, redirectUri, state, challenge, expiresAt: now() + TICKET_LIFETIME_MS, nonce: newToken() };
    return redirect(`/connect/${sign(ticket)}`);
  }

  async function token(request: Request): Promise<Response> {
    const text = await request.text();
    if (text.length > MAX_FORM_BYTES) return oauthError("invalid_request");
    const form = new URLSearchParams(text);
    const clientId = form.get("client_id");
    const grant = form.get("grant_type");
    if (grant !== "authorization_code" && grant !== "refresh_token") return oauthError("unsupported_grant_type");
    if (!isThisResource(request, form.get("resource"))) return oauthError("invalid_target");

    let tokens: Tokens | undefined;
    if (grant === "authorization_code") {
      const code = form.get("code");
      const verifier = form.get("code_verifier");
      if (!clientId || !code || !verifier) return oauthError("invalid_request");
      tokens = connections.redeem(code, { clientId, verifier, redirectUri: form.get("redirect_uri") });
    } else {
      const refresh = form.get("refresh_token");
      if (!clientId || !refresh) return oauthError("invalid_request");
      tokens = connections.refresh(refresh, clientId);
    }
    if (!tokens) return oauthError("invalid_grant");
    return Response.json(
      { access_token: tokens.access, token_type: "Bearer", expires_in: ACCESS_LIFETIME_MS / 1000, refresh_token: tokens.refresh },
      { headers: noStore },
    );
  }

  return {
    /** Everything an assistant asks for under /oauth/ and /.well-known/. */
    async handle(request: Request): Promise<Response> {
      const { pathname } = new URL(request.url);
      const origin = siteOrigin(request);
      switch (`${request.method} ${pathname}`) {
        case `GET ${resourceMetadataPath}`:
        case "GET /.well-known/oauth-protected-resource":
          return Response.json({
            resource: `${origin}${MCP_PATH}`,
            authorization_servers: [origin],
            bearer_methods_supported: ["header"],
            resource_name: "Kohaat",
          });
        case "GET /.well-known/oauth-authorization-server":
          return Response.json({
            issuer: origin,
            authorization_endpoint: `${origin}/oauth/authorize`,
            token_endpoint: `${origin}/oauth/token`,
            registration_endpoint: `${origin}/oauth/register`,
            response_types_supported: ["code"],
            grant_types_supported: ["authorization_code", "refresh_token"],
            code_challenge_methods_supported: ["S256"],
            token_endpoint_auth_methods_supported: ["none"],
            authorization_response_iss_parameter_supported: true,
          });
        case "POST /oauth/register":
          return register(request);
        case "GET /oauth/authorize":
          return authorize(request);
        case "POST /oauth/token":
          return token(request);
      }
      return new Response("Not found", { status: 404 });
    },

    /** The page that asks, under /api/connect/. Undefined when the request is not one of these. */
    async page(request: Request, user: User | undefined): Promise<Response | undefined> {
      const { pathname } = new URL(request.url);
      const match = /^\/api\/connect\/([^/]+)(\/allow|\/deny)?$/.exec(pathname);
      if (!match) return undefined;
      const [, signed, answer] = match;
      if (request.method === "GET" && !answer) {
        const ticket = open(signed!);
        const url = new URL(ticket.redirectUri);
        return json({
          name: readClient(ticket.clientId)!.name,
          destination: url.protocol === "https:" ? url.hostname : null,
          account: user ? { name: user.name, email: accounts.details(user.id).email } : null,
        } satisfies ConnectRequest);
      }
      if (request.method !== "POST" || !answer) return undefined;
      if (!user) throw new HttpError(401, "unauthorized");
      const { account } = await readJson(request);
      // Another tab may have logged in as somebody else since the page was drawn.
      if (answer === "/allow" && account !== accounts.details(user.id).email) throw new HttpError(409, "account-changed");
      // Opened after the body is read, so that two answers at once cannot both pass.
      const ticket = open(signed!);
      const issuer = siteOrigin(request);
      const { clientId, redirectUri, challenge } = ticket;
      const result: Record<string, string> =
        answer === "/deny"
          ? { error: "access_denied" }
          : { code: connections.issueCode({ userId: user.id, name: readClient(clientId)!.name, clientId, redirectUri, challenge }) };
      spend(ticket);
      return json({ redirectTo: backTo(ticket, issuer, result) });
    },
  };
}

export type OAuth = ReturnType<typeof createOAuth>;
