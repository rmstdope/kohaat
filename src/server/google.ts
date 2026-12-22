/** Logging in with Google: the OpenID Connect authorization code flow, with PKCE. */

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  authUrl: string;
  tokenUrl: string;
}

export const GOOGLE_ENDPOINTS = {
  authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenUrl: "https://oauth2.googleapis.com/token",
};

/**
 * The Google set up by the environment, or undefined when there is none. Outside
 * production a stand-in on this machine can take Google's place.
 */
export function googleFromEnv(env: Record<string, string | undefined>): GoogleConfig | undefined {
  const { NODE_ENV, GOOGLE_FAKE_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = env;
  if (NODE_ENV !== "production" && GOOGLE_FAKE_URL) {
    const origin = new URL(GOOGLE_FAKE_URL).origin;
    return { clientId: "kohaat-local", clientSecret: "local", authUrl: `${origin}/auth`, tokenUrl: `${origin}/token` };
  }
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return undefined;
  return { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, ...GOOGLE_ENDPOINTS };
}

export interface GoogleProfile {
  /** Google's own id of the account; the address may change, this never does. */
  sub: string;
  email: string;
  fullName: string;
  /** What others see. The full name when Google gives no first name. */
  firstName: string;
}

const TIMEOUT_MS = 10_000;
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export const challengeFor = (verifier: string) => new Bun.CryptoHasher("sha256").update(verifier).digest("base64url");

export function authorizationUrl(config: GoogleConfig, request: { redirectUri: string; state: string; challenge: string }): string {
  const url = new URL(config.authUrl);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: request.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    // Also when only one account is known, so the next person on a shared computer gets in as themselves.
    prompt: "select_account",
    state: request.state,
    code_challenge: request.challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

/** Trades the code Google sent back for who logged in; throws if that cannot be trusted. */
export async function exchangeCode(
  config: GoogleConfig,
  request: { code: string; redirectUri: string; verifier: string; now: number },
): Promise<GoogleProfile> {
  const response = await fetch(config.tokenUrl, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code: request.code,
      redirect_uri: request.redirectUri,
      code_verifier: request.verifier,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Google refused the code with status ${response.status}`);
  const { id_token: token } = (await response.json()) as { id_token?: unknown };
  if (typeof token !== "string") throw new Error("Google sent no id_token");

  // The token comes straight from Google over TLS, so its claims are checked but
  // not its signature (OpenID Connect Core 3.1.3.7).
  const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as Record<string, unknown>;
  const text = (key: string) => {
    const value = claims[key];
    return typeof value === "string" ? value.trim() : "";
  };
  if (!ISSUERS.includes(text("iss"))) throw new Error("Wrong issuer");
  if (claims.aud !== config.clientId) throw new Error("Wrong audience");
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= request.now) throw new Error("Expired token");
  if (claims.email_verified !== true) throw new Error("Unverified address");

  const sub = text("sub");
  const email = text("email");
  const fullName = text("name") || text("given_name");
  if (!sub || !email || !fullName) throw new Error("Google sent too little about the account");
  return { sub, email, fullName, firstName: text("given_name") || fullName };
}
