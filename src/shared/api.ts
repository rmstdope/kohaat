/** Types shared by the HTTP API and the client. */

export interface User {
  id: number;
  username: string;
  isAdmin: boolean;
}

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_USERNAME_LENGTH = 30;

/** Machine-readable error codes; the client turns them into Swedish text. */
export type ApiErrorCode =
  | "bad-request"
  | "unauthorized"
  | "forbidden"
  | "not-found"
  | "rate-limited"
  | "invalid-credentials"
  | "username-invalid"
  | "username-taken"
  | "password-too-short"
  | "cannot-delete-self"
  | "quiz-invalid"
  | "image-invalid"
  | "image-too-large"
  | "import-invalid"
  | "quiz-empty"
  | "game-not-found";

export interface ApiErrorBody {
  error: ApiErrorCode;
}

export interface Credentials {
  username: string;
  password: string;
}
