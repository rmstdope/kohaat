import type { Database } from "bun:sqlite";
import type { AccountDetails, AccountSummary, User } from "../shared/api";
import { isPassword, nameProblem, normalizeEmail } from "../shared/signup";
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

/** Only a hash of a token is stored, so a leaked database opens no sessions. */
export const hashToken = (token: string) => new Bun.CryptoHasher("sha256").update(token).digest("hex");

export const newToken = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

/** An account made with email has no Google id; this stands in its place. */
const NO_GOOGLE = "none:";

/** Compared against when there is no account, so that the answer takes as long. */
const dummyHash = Bun.password.hashSync(newToken());

const byName = new Intl.Collator("sv");

/** Accounts, made with Google or with email, and login sessions. */
export class Accounts {
  private readonly adminEmail: string;

  /** The account with `adminEmail` is the admin; it is read from the settings, never stored. */
  constructor(
    private readonly db: Database,
    adminEmail = "",
  ) {
    this.adminEmail = adminEmail.trim().toLowerCase();
    // The accounts from before Google are no more. Their quizzes lose their owner and go to the admin.
    this.db.query("DELETE FROM users WHERE google_sub IS NULL").run();
    this.adoptQuizzes();
  }

  /**
   * Logs in who Google says it is, making the account the first time. An account made
   * with email for the same address is the same person's.
   */
  signIn({ sub, email, fullName, firstName }: GoogleProfile): { user: User; created: boolean } {
    const address = normalizeEmail(email);
    const existing = (this.db.query("SELECT id FROM users WHERE google_sub = ?").get(sub) ??
      this.db.query("SELECT id FROM users WHERE lower(email) = ? AND google_sub LIKE ? || '%'").get(address, NO_GOOGLE)) as {
      id: number;
    } | null;
    const row = existing
      ? (this.db
          .query(
            `UPDATE users SET google_sub = ?, email = ?,
               full_name = CASE own_name WHEN 1 THEN full_name ELSE ? END,
               first_name = CASE own_name WHEN 1 THEN first_name ELSE ? END
             WHERE id = ? RETURNING *`,
          )
          .get(sub, email, fullName, firstName, existing.id) as UserRow)
      : (this.db
          .query(
            `INSERT INTO users (username, password_hash, google_sub, email, full_name, first_name)
             VALUES (?, '', ?, ?, ?, ?) RETURNING *`,
          )
          .get(`google:${sub}`, sub, email, fullName, firstName) as UserRow);
    // Google has confirmed the address, so a sign-up nobody finished for it is thrown away.
    this.db.query("DELETE FROM signups WHERE email = ?").run(address);
    return { user: this.settle(row), created: !existing };
  }

  /**
   * The address has been confirmed with its code: the password now logs in to the account
   * with that address, which is made with the chosen name if there was none.
   */
  confirm(email: string, name: string, passwordHash: string): { user: User; created: boolean } {
    const existing = this.withAddress(email);
    const id =
      existing ??
      (
        this.db
          .query(
            `INSERT INTO users (username, password_hash, google_sub, email, full_name, own_name)
             VALUES (?1, '', ?1, ?2, ?3, 1) RETURNING id`,
          )
          .get(`${NO_GOOGLE}${newToken()}`, email, name) as { id: number }
      ).id;
    // A password that is replaced lets no assistant go on reading; a first one replaces none.
    if (this.passwordHash(id)) this.disconnect(id);
    return { user: this.settle(this.setPassword(id, email, passwordHash)), created: existing === undefined };
  }

  hasAccount(email: string): boolean {
    return this.withAddress(email) !== undefined;
  }

  /**
   * Gives the account with this address a new password, ends every login to it and
   * disconnects its assistants.
   * Undefined when there is no such account: this never makes one.
   */
  resetPassword(email: string, passwordHash: string): { user: User; disconnected: boolean } | undefined {
    return this.db.transaction(() => {
      const id = this.withAddress(email);
      if (id === undefined) return undefined;
      const row = this.setPassword(id, email, passwordHash);
      this.db.query("DELETE FROM sessions WHERE user_id = ?").run(id);
      const disconnected = this.disconnect(id);
      // A password somebody else chose for the address while signing up is not to come back.
      this.db.query("DELETE FROM signups WHERE email = ?").run(email);
      return { user: this.settle(row), disconnected };
    })();
  }

  /** The account this address and password log in to. */
  async checkPassword(email: string, password: string): Promise<User | undefined> {
    const find = () =>
      this.db.query("SELECT * FROM users WHERE lower(email) = ? AND password_hash <> ''").get(email) as
        | (UserRow & { password_hash: string })
        | null;
    const row = find();
    const right = await Bun.password.verify(password, row?.password_hash ?? dummyHash);
    // Read again: the password may have been replaced, and every login ended, meanwhile.
    return row && right && find()?.password_hash === row.password_hash ? this.toUser(row) : undefined;
  }

  find(userId: number): User | undefined {
    const row = this.db.query("SELECT * FROM users WHERE id = ?").get(userId) as UserRow | null;
    return row ? this.toUser(row) : undefined;
  }

  /** Empty for an account without a password, undefined when there is no account. */
  passwordHash(userId: number): string | undefined {
    const row = this.db.query("SELECT password_hash FROM users WHERE id = ?").get(userId) as { password_hash: string } | null;
    return row?.password_hash;
  }

  /** Returns the secret token to put in the session cookie. */
  createSession(userId: number, now: number): string {
    this.db.query("DELETE FROM sessions WHERE expires_at <= ?").run(now);
    const token = newToken();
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

  /** What the account's own page shows. */
  details(userId: number): AccountDetails {
    const row = this.db
      .query(
        `SELECT users.*, COUNT(quizzes.id) AS quiz_count, COALESCE(SUM(quizzes.shared), 0) AS shared_count
         FROM users LEFT JOIN quizzes ON quizzes.owner_id = users.id WHERE users.id = ? GROUP BY users.id`,
      )
      .get(userId) as (SummaryRow & { password_hash: string }) | null;
    if (!row) throw new HttpError(404, "not-found");
    const { isAdmin, name } = this.toUser(row);
    return { name, email: row.email, isAdmin, hasPassword: row.password_hash !== "", quizCount: row.quiz_count, sharedCount: row.shared_count };
  }

  /** The name others see is the one chosen; Google's no longer replaces it. */
  rename(userId: number, name: string): User {
    const chosen = name.trim();
    if (nameProblem(chosen)) throw new HttpError(400, "bad-request");
    const row = this.db
      .query("UPDATE users SET full_name = ?, first_name = '', own_name = 1 WHERE id = ? RETURNING *")
      .get(chosen, userId) as UserRow | null;
    if (!row) throw new HttpError(404, "not-found");
    return this.toUser(row);
  }

  /**
   * Replaces the password, given the one the account has now, and ends every login to it
   * except the one with `keepToken`, and disconnects its assistants. True when there
   * were any.
   */
  async changePassword(userId: number, current: string, password: string, keepToken: string | undefined): Promise<boolean> {
    if (!isPassword(password)) throw new HttpError(400, "bad-request");
    const find = () => this.db.query("SELECT password_hash FROM users WHERE id = ?").get(userId) as { password_hash: string } | null;
    const old = find()?.password_hash;
    if (!old) throw new HttpError(400, "bad-request");
    if (!(await Bun.password.verify(current, old))) throw new HttpError(400, "password-wrong");
    const hash = await Bun.password.hash(password);
    return this.db.transaction(() => {
      // Read again: the password may have been replaced while this one was hashed.
      const { changes } = this.db.query("UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?").run(hash, userId, old);
      if (changes === 0) throw new HttpError(400, "password-wrong");
      this.db.query("DELETE FROM sessions WHERE user_id = ? AND token_hash IS NOT ?").run(userId, keepToken ? hashToken(keepToken) : null);
      return this.disconnect(userId);
    })();
  }

  /** Lets no AI assistant read for this account any longer. True when there was one. */
  private disconnect(userId: number): boolean {
    return this.db.query("DELETE FROM connections WHERE user_id = ? RETURNING id").all(userId).length > 0;
  }

  /** The account that the password for this address belongs to. */
  private withAddress(email: string): number | undefined {
    const row = this.db
      .query("SELECT id FROM users WHERE lower(email) = ? ORDER BY password_hash <> '' DESC, id DESC LIMIT 1")
      .get(email) as { id: number } | null;
    return row?.id;
  }

  /** The password logs in to this account, and to no other with the same address. */
  private setPassword(id: number, email: string, passwordHash: string): UserRow {
    this.db.query("UPDATE users SET password_hash = '' WHERE lower(email) = ? AND id <> ?").run(email, id);
    return this.db.query("UPDATE users SET password_hash = ? WHERE id = ? RETURNING *").get(passwordHash, id) as UserRow;
  }

  /** What follows when an account has been logged in to with a confirmed address. */
  private settle(row: UserRow): User {
    const user = this.toUser(row);
    // The admin's address may have moved here from another account.
    if (user.isAdmin) this.db.query("UPDATE users SET email = '' WHERE lower(email) = ? AND id <> ?").run(this.adminEmail, user.id);
    this.adoptQuizzes();
    return user;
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
