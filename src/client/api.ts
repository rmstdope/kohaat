import type { ApiErrorBody, ApiErrorCode } from "../shared/api";
import { texts } from "./texts";

export class ApiError extends Error {
  constructor(readonly code: ApiErrorCode | undefined) {
    super(code ? texts.errors[code] : texts.unknownError);
  }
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
  if (response.ok) return (await response.json()) as T;
  const error = (await response.json().catch(() => undefined)) as ApiErrorBody | undefined;
  throw new ApiError(error?.error);
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : texts.unknownError;
}
