import type { ApiErrorBody, ApiErrorCode } from "../shared/api";
import { texts } from "./texts";

export class ApiError extends Error {
  constructor(readonly code: ApiErrorCode | undefined) {
    super(code ? texts.errors[code] : texts.unknownError);
  }
}

let unauthorized = () => {};

/** Called when the server no longer knows who is logged in. */
export function onUnauthorized(listener: () => void): void {
  unauthorized = listener;
}

/** For requests made without `api`. */
export function noticeStatus(status: number): void {
  if (status === 401) unauthorized();
}

/** Calls the JSON API; failures become an ApiError whose message is ready to show. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(undefined);
  }
  noticeStatus(response.status);
  if (response.ok) return (await response.json()) as T;
  const error = (await response.json().catch(() => undefined)) as ApiErrorBody | undefined;
  throw new ApiError(error?.error);
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : texts.unknownError;
}
