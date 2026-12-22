import type { Database } from "bun:sqlite";
import type { AccountSummary, User } from "../shared/api";
import type { GoogleProfile } from "./google";
import { HttpError } from "./http";

export const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

interface UserRow {
  id: number;
  email: string;
  full_name: string;
  first_name: string;
}

interface SummaryRow extends UserRow {
  quiz_count: number;
  shared_count: number;
}

/** Only a hash of the session token is stored, so a leaked database opens no sessions. */
const hashToken = (token: string) => new Bun.CryptoHasher("sha256").update(token).digest("hex");

const byName = new Intl.Collator("sv");

/** Accounts, which come from Google, and login sessions. */
export class Accounts {
  private readonly adminEmail: string;

  /** The account with `adminEmail` is the admin; it is read from the settings, never stored. */
  constructor(
    private readonly db: Database,
    adminEmail = "",
  ) {
    this.adminEmail = adminEmail.trim().toLowerCase();
    // Usernames and passwords are no more. Their quizzes lose their owner and go to the admin.
    this.db.query("DELETE FROM users WHERE google_sub IS NULL").run();
    this.adoptQuizzes();
  }

  /** Logs in who Google says it is, making the account the first time. */
  signIn({ sub, email, fullName, firstName }: GoogleProfile): { user: User; created: boolean } {
    const existing = this.db.query("SELECT id FROM users WHERE google_sub = ?").get(sub) as { id: number } | null;
    const row = existing
      ? (this.db
          .query("UPDATE users SET email = ?, full_name = ?, first_name = ? WHERE id = ? RETURNING *")
          .get(email, fullName, firstName, existing.id) as UserRow)
      : (this.db
          .query(
            `INSERT INTO users (username, password_hash, google_sub, email, full_name, first_name)
             VALUES (?, '', ?, ?, ?, ?) RETURNING *`,
          )
          .get(`google:${sub}`, sub, email, fullName, firstName) as UserRow);
    const user = this.toUser(row);
    // The admin's address may have moved here from another Google account.
    if (user.isAdmin) this.db.query("UPDATE users SET email = '' WHERE lower(email) = ? AND id <> ?").run(this.adminEmail, user.id);
    this.adoptQuizzes();
    return { user, created: !existing };
  }

  /** Returns the secret token to put in the session cookie. */
  createSession(userId: number, now: number): string {
    this.db.query("DELETE FROM sessions WHERE expires_at <= ?").run(now);
    const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
    this.db
      .query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
      .run(hashToken(token), userId, now + SESSION_LIFETIME_MS);
    return token;
  }

  userForSession(token: string, now: number): User | undefined {
    const row = this.db
      .query(
        `SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
         WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
      )
      .get(hashToken(token), now) as UserRow | null;
    return row ? this.toUser(row) : undefined;
  }

  endSession(token: string): void {
    this.db.query("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }

  /** Every account: the admin first, then in A–Ö order. */
  list(): AccountSummary[] {
    const rows = this.db
      .query(
        `SELECT users.*, COUNT(quizzes.id) AS quiz_count, COALESCE(SUM(quizzes.shared), 0) AS shared_count
         FROM users LEFT JOIN quizzes ON quizzes.owner_id = users.id GROUP BY users.id`,
      )
      .all() as SummaryRow[];
    return rows
      .map((row) => ({
        ...this.toUser(row),
        fullName: row.full_name,
        email: row.email,
        quizCount: row.quiz_count,
        sharedCount: row.shared_count,
      }))
      .sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin) || byName.compare(a.fullName, b.fullName));
  }

  /** Deletes the account with all its quizzes, and so logs it out everywhere. */
  delete(userId: number): void {
    this.db.transaction(() => {
      this.db.query("DELETE FROM quizzes WHERE owner_id = ?").run(userId);
      const { changes } = this.db.query("DELETE FROM users WHERE id = ?").run(userId);
      if (changes === 0) throw new HttpError(404, "not-found");
    })();
  }

  /** A quiz without an owner is the admin's, as soon as the admin has an account. */
  private adoptQuizzes(): void {
    this.db
      .query("UPDATE quizzes SET owner_id = (SELECT id FROM users WHERE lower(email) = ? LIMIT 1) WHERE owner_id IS NULL")
      .run(this.adminEmail);
  }

  private toUser(row: UserRow): User {
    return {
      id: row.id,
      name: row.first_name || row.full_name,
      isAdmin: this.adminEmail !== "" && row.email.toLowerCase() === this.adminEmail,
    };
  }
}
