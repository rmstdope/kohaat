import type { ApiErrorBody, ApiErrorCode } from "../shared/api";

const noStore = { "Cache-Control": "no-store" };
const MAX_JSON_BYTES = 256 * 1024;

/** Thrown anywhere in a handler to answer with an error code. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
  ) {
    super(code);
  }
}

export function json(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return Response.json(body, { status: init.status ?? 200, headers: { ...noStore, ...init.headers } });
}

export function errorResponse(error: HttpError): Response {
  const body: ApiErrorBody = { error: error.code };
  return json(body, { status: error.status });
}

/** Reads a JSON object body; anything else is a bad request. */
export async function readJson(request: Request, maxBytes = MAX_JSON_BYTES): Promise<Record<string, unknown>> {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    throw new HttpError(400, "bad-request");
  }
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(400, "bad-request");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, "bad-request");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new HttpError(400, "bad-request");
  }
  return value as Record<string, unknown>;
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("Cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator !== -1 && part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }
  return undefined;
}

/** Caddy terminates TLS; plain HTTP only happens in local development. */
export const isHttps = (request: Request) => request.headers.get("X-Forwarded-Proto") === "https";

/** The address the person or program used to get here: this same site. */
export const siteOrigin = (request: Request) => `${isHttps(request) ? "https" : "http"}://${request.headers.get("Host")}`;

/**
 * The client address for rate limiting. In production the only way in is the
 * Caddy edge, which appends the real client address to X-Forwarded-For.
 */
export function clientAddress(request: Request, socketAddress: string | undefined): string {
  const forwarded = request.headers.get("X-Forwarded-For")?.split(",").at(-1)?.trim();
  return forwarded || socketAddress || "unknown";
}

/**
 * Refuses state-changing requests sent by another site's page. Browsers attach
 * Origin to such requests; non-browser clients without it carry no cookies of
 * a victim, so they are let through.
 */
export function isCrossSite(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.get("Host");
  } catch {
    return true;
  }
}
