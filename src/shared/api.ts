/** Types shared by the HTTP API and the client. */

export interface User {
  id: number;
  /** What others see: the first name from Google, or the full name. */
  name: string;
  isAdmin: boolean;
}

/** One row of the admin's list of accounts. */
export interface AccountSummary extends User {
  fullName: string;
  email: string;
  quizCount: number;
  sharedCount: number;
}

/** Machine-readable error codes; the client turns them into Swedish text. */
export type ApiErrorCode =
  | "bad-request"
  | "unauthorized"
  | "forbidden"
  | "not-found"
  | "rate-limited"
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
