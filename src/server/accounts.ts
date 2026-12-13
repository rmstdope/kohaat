import type { Database } from "bun:sqlite";
import { MAX_USERNAME_LENGTH, MIN_PASSWORD_LENGTH, type User } from "../shared/api";
import { HttpError } from "./http";

export const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  is_admin: number;
}

const toUser = (row: UserRow): User => ({ id: row.id, username: row.username, isAdmin: row.is_admin === 1 });

/** Only a hash of the session token is stored, so a leaked database opens no sessions. */
const hashToken = (token: string) => new Bun.CryptoHasher("sha256").update(token).digest("hex");

/** Verified against when the username is unknown, so both cases take the same time. */
const dummyHash = Bun.password.hashSync("no such user");

/** User accounts and login sessions. */
export class Accounts {
  constructor(private readonly db: Database) {}

  /**
   * Makes the account from the environment the one and only admin, creating
   * it or resetting its password as needed. This is also the recovery path
   * for a forgotten admin password.
   */
  async ensureAdmin(username: string, password: string): Promise<void> {
    const name = username.trim();
    const existing = this.findByUsername(name);
    if (!existing) {
      this.db
        .query("INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, 1)")
        .run(name, await Bun.password.hash(password));
    } else if (!(await Bun.password.verify(password, existing.password_hash))) {
      this.db.query("UPDATE users SET password_hash = ? WHERE id = ?").run(await Bun.password.hash(password), existing.id);
      this.db.query("DELETE FROM sessions WHERE user_id = ?").run(existing.id);
    }
    this.db.query("UPDATE users SET is_admin = (username = ? COLLATE NOCASE)").run(name);
  }

  async verify(username: string, password: string): Promise<User | undefined> {
    const row = this.findByUsername(username.trim());
    const valid = await Bun.password.verify(password, row?.password_hash ?? dummyHash);
    return row && valid ? toUser(row) : undefined;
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
    return row ? toUser(row) : undefined;
  }

  endSession(token: string): void {
    this.db.query("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }

  list(): User[] {
    return (this.db.query("SELECT * FROM users ORDER BY username COLLATE NOCASE").all() as UserRow[]).map(toUser);
  }

  async create(username: string, password: string): Promise<User> {
    const name = username.trim();
    if (name.length === 0 || name.length > MAX_USERNAME_LENGTH) throw new HttpError(400, "username-invalid");
    requirePassword(password);
    if (this.findByUsername(name)) throw new HttpError(409, "username-taken");
    const row = this.db
      .query("INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, 0) RETURNING *")
      .get(name, await Bun.password.hash(password)) as UserRow;
    return toUser(row);
  }

  /** Also logs the user out everywhere. */
  async setPassword(userId: number, password: string): Promise<void> {
    requirePassword(password);
    const { changes } = this.db
      .query("UPDATE users SET password_hash = ? WHERE id = ?")
      .run(await Bun.password.hash(password), userId);
    if (changes === 0) throw new HttpError(404, "not-found");
    this.db.query("DELETE FROM sessions WHERE user_id = ?").run(userId);
  }

  delete(userId: number): void {
    const { changes } = this.db.query("DELETE FROM users WHERE id = ?").run(userId);
    if (changes === 0) throw new HttpError(404, "not-found");
  }

  private findByUsername(username: string): UserRow | undefined {
    return (this.db.query("SELECT * FROM users WHERE username = ? COLLATE NOCASE").get(username) as UserRow | null) ?? undefined;
  }
}

function requirePassword(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) throw new HttpError(400, "password-too-short");
}
