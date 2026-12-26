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

/** What the creator's own page shows about the account. */
export interface AccountDetails {
  name: string;
  email: string;
  isAdmin: boolean;
  /** The account can be logged in to with a password. */
  hasPassword: boolean;
  quizCount: number;
  sharedCount: number;
}

/** One AI assistant let in, as the account's own page lists it. */
export interface AssistantConnection {
  id: number;
  /** As the assistant calls itself; null when it gave no name. */
  name: string | null;
  /** Milliseconds. */
  connectedAt: number;
  lastUsedAt: number | null;
  /** False for one let in while assistants could only read. */
  canChange: boolean;
}

/** What the page that asks shows. */
export interface ConnectRequest {
  name: string | null;
  /** The web address one is sent back to; null when that is a program on this computer. */
  destination: string | null;
  /** Who is logged in. */
  account: { name: string; email: string } | null;
}

/** A new password has been saved. */
export interface NewPasswordResponse {
  /** AI assistants were connected, and are not any longer. */
  disconnected: boolean;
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
  | "quiz-changed"
  | "image-invalid"
  | "image-too-large"
  | "import-invalid"
  | "quiz-empty"
  | "game-not-found"
  | "login-failed"
  | "password-wrong"
  | "mail-failed"
  | "too-many-codes"
  | "code-wrong"
  | "code-locked"
  | "code-expired"
  | "signup-gone"
  | "reset-gone"
  | "reset-late"
  | "connect-late"
  | "account-changed";

/** Who is logged in, and whether an account can be made with email here. */
export interface MeResponse {
  user: User | null;
  /** A service that sends the codes is set up. */
  emailLogin: boolean;
}

/** A password logs in, or the address first has to be confirmed with the code. */
export type EmailLoginResponse =
  | { next: "quizzes" }
  | { next: "code"; email: string; unconfirmed: boolean };

/** A sign-up waiting for its code, as far as the browser that started it may know it. */
export interface PendingSignup {
  email: string;
  name: string;
}

/**
 * A new password being asked for, as far as the browser that asked may know it: the code
 * is waited for, the password is, or it was not saved in time.
 */
export interface PendingReset {
  email: string;
  stage: "code" | "password" | "late";
}

export interface ApiErrorBody {
  error: ApiErrorCode;
}
