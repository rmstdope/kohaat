/** Sign-ups with email that are waiting for their code. */
import type { Database } from "bun:sqlite";
import type { PendingSignup, User } from "../shared/api";
import type { SignupInput } from "../shared/signup";
import { type Accounts, hashToken, newToken } from "./accounts";
import { HttpError } from "./http";
import type { Mailer } from "./mail";
import { type Booking, SendLimit } from "./sendLimit";

const MINUTE_MS = 60 * 1000;
export const CODE_LIFETIME_MS = 30 * MINUTE_MS;
/** A sign-up nobody finished is deleted after this; the page about personal data says so. */
export const SIGNUP_LIFETIME_MS = 24 * 60 * MINUTE_MS;
const WRONG_TRIES = 5;

interface SignupRow {
  id: number;
  email: string;
  name: string;
  password_hash: string;
  code_hash: string;
  old_code_hashes: string;
  wrong_tries: number;
  sent_at: number;
  created_at: number;
}

const newCode = () => {
  // 32 bits over a million codes: the leftover favours none of them noticeably.
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return String(value % 1_000_000).padStart(6, "0");
};

export class Signups {
  private readonly limit = new SendLimit();

  constructor(
    private readonly db: Database,
    private readonly accounts: Accounts,
    private readonly mailer: Mailer | undefined,
    private readonly now: () => number,
  ) {}

  /** Deletes the sign-ups that are a day old. */
  sweep(): void {
    this.db.query("DELETE FROM signups WHERE created_at <= ?").run(this.now() - SIGNUP_LIFETIME_MS);
  }

  /** The sign-up this browser is waiting with. */
  pending(token: string | undefined): PendingSignup | undefined {
    const row = token ? this.byToken(token) : undefined;
    return row && { email: row.email, name: row.name };
  }

  /**
   * Starts or restarts a sign-up and sends its code. `token` is what this browser
   * already had; the returned one is what it holds from now on.
   */
  async start({ name, email, password }: SignupInput, token: string | undefined, place: string): Promise<string> {
    const had = token ? this.byToken(token) : undefined;
    let row = had?.email === email ? had : await this.withPassword(email, password);
    // A code just sent still works; sending another is not allowed yet.
    if (row && this.justSent(row)) {
      await this.rename(row.id, name, password);
      // Gone meanwhile: Google logged the address in, and the sign-up with it.
      if (!this.byId(row.id)) throw new HttpError(502, "mail-failed");
    } else {
      const booking = this.book(email, place, row);
      // Somebody else's code went to the address just now; trying again shortly works.
      if (booking === "too-soon") throw new HttpError(502, "mail-failed");
      const passwordHash = await Bun.password.hash(password);
      const code = newCode();
      if (row) {
        await this.send(email, code, booking);
        // Gone meanwhile: Google logged the address in, and the sign-up with it.
        if (!this.byId(row.id)) throw new HttpError(502, "mail-failed");
        this.replaceCode(row.id, code);
        this.db
          .query("UPDATE signups SET name = ?, password_hash = ?, created_at = ? WHERE id = ?")
          .run(name, passwordHash, this.now(), row.id);
      } else {
        // Written before the mail goes, so that a Google login meanwhile can throw it away.
        const { id } = this.db
          .query(
            `INSERT INTO signups (email, name, password_hash, code_hash, sent_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
          )
          .get(email, name, passwordHash, hashToken(code), this.now(), this.now()) as { id: number };
        try {
          await this.send(email, code, booking);
        } catch (error) {
          this.db.query("DELETE FROM signups WHERE id = ?").run(id);
          throw error;
        }
        row = this.byId(id);
        if (!row) throw new HttpError(502, "mail-failed");
      }
    }
    // The address was changed: the sign-up for the earlier one is over.
    if (had && had.id !== row.id) this.db.query("DELETE FROM signups WHERE id = ?").run(had.id);
    return this.attach(row.id, token);
  }

  /**
   * Somebody logs in to a sign-up they never confirmed. Returns undefined when no
   * sign-up has this address and password; otherwise sends a new code unless one
   * just went, and says whether it did.
   */
  async resume(
    email: string,
    password: string,
    token: string | undefined,
    place: string,
  ): Promise<{ token: string; sent: boolean } | undefined> {
    const row = await this.withPassword(email, password);
    if (!row) return undefined;
    let sent = false;
    if (!this.justSent(row)) {
      const booking = this.book(email, place, row);
      if (booking === "too-soon") throw new HttpError(502, "mail-failed");
      const code = newCode();
      await this.send(email, code, booking);
      // Gone meanwhile: Google logged the address in, and the password with it is thrown away.
      if (!this.byId(row.id)) return undefined;
      this.replaceCode(row.id, code);
      sent = true;
    }
    // Gone meanwhile, while the password was looked at.
    if (!this.byId(row.id)) return undefined;
    return { token: this.attach(row.id, token), sent };
  }

  /**
   * A new code on request, unless the last one is less than a minute old. `waitMs` is
   * how long it is until another may be asked for.
   */
  async resend(token: string | undefined, place: string): Promise<{ sent: boolean; waitMs: number }> {
    const row = this.require(token);
    if (this.justSent(row)) return { sent: false, waitMs: MINUTE_MS - (this.now() - row.sent_at) };
    const booking = this.book(row.email, place, row);
    if (booking === "too-soon") return { sent: false, waitMs: MINUTE_MS };
    const code = newCode();
    await this.send(row.email, code, booking);
    this.require(token);
    this.replaceCode(row.id, code);
    return { sent: true, waitMs: MINUTE_MS };
  }

  /** The right code makes the account, or gives the one there was its new password. */
  confirm(token: string | undefined, typed: string): { user: User; created: boolean } {
    const row = this.require(token);
    const hash = hashToken(typed.replace(/\D/g, ""));
    if (row.wrong_tries >= WRONG_TRIES) throw new HttpError(400, "code-locked");
    if (this.now() - row.sent_at >= CODE_LIFETIME_MS) throw new HttpError(400, "code-expired");
    if ((JSON.parse(row.old_code_hashes) as string[]).includes(hash)) throw new HttpError(400, "code-expired");
    if (hash !== row.code_hash) {
      this.db.query("UPDATE signups SET wrong_tries = wrong_tries + 1 WHERE id = ?").run(row.id);
      throw new HttpError(400, row.wrong_tries + 1 >= WRONG_TRIES ? "code-locked" : "code-wrong");
    }
    return this.db.transaction(() => {
      const account = this.accounts.confirm(row.email, row.name, row.password_hash);
      this.db.query("DELETE FROM signups WHERE email = ?").run(row.email);
      return account;
    })();
  }

  // Internals

  private byToken(token: string): SignupRow | undefined {
    const row = this.db
      .query(
        `SELECT signups.* FROM signup_browsers JOIN signups ON signups.id = signup_browsers.signup_id
         WHERE signup_browsers.token_hash = ? AND signups.created_at > ?`,
      )
      .get(hashToken(token), this.now() - SIGNUP_LIFETIME_MS) as SignupRow | null;
    return row ?? undefined;
  }

  private byId(id: number): SignupRow | undefined {
    return (this.db.query("SELECT * FROM signups WHERE id = ?").get(id) as SignupRow | null) ?? undefined;
  }

  /** A place for one more mail; `row` is the sign-up whose code it replaces, if any. */
  private book(email: string, place: string, row: SignupRow | undefined): Booking | "too-soon" {
    const locked = row !== undefined && row.wrong_tries >= WRONG_TRIES;
    const booking = this.limit.book(email, place, this.now(), locked);
    if (booking === "too-many") throw new HttpError(429, "too-many-codes");
    return booking;
  }

  private require(token: string | undefined): SignupRow {
    const row = token ? this.byToken(token) : undefined;
    if (!row) throw new HttpError(404, "signup-gone");
    return row;
  }

  /** The latest sign-up for the address that was given this password. */
  private async withPassword(email: string, password: string): Promise<SignupRow | undefined> {
    const rows = this.db
      .query("SELECT * FROM signups WHERE email = ? AND created_at > ? ORDER BY sent_at DESC")
      .all(email, this.now() - SIGNUP_LIFETIME_MS) as SignupRow[];
    for (const row of rows) {
      if (await Bun.password.verify(password, row.password_hash)) return row;
    }
    return undefined;
  }

  /** Whether its code still works and is too new to be replaced. */
  private justSent(row: SignupRow): boolean {
    return this.now() - row.sent_at < MINUTE_MS && row.wrong_tries < WRONG_TRIES;
  }

  private async rename(id: number, name: string, password: string): Promise<void> {
    const passwordHash = await Bun.password.hash(password);
    this.db.query("UPDATE signups SET name = ?, password_hash = ? WHERE id = ?").run(name, passwordHash, id);
  }

  /** A mail that could not be sent does not count against the limit. */
  private async send(email: string, code: string, booking: Booking): Promise<void> {
    try {
      if (!this.mailer) throw new Error("No mail service is set up");
      await this.mailer.sendCode(email, code);
    } catch (error) {
      booking.release();
      console.error(error);
      throw new HttpError(502, "mail-failed");
    }
  }

  private replaceCode(id: number, code: string): void {
    // Read again: another code may have been sent while this one was on its way.
    const row = this.byId(id)!;
    const codeHash = hashToken(code);
    const older = [...(JSON.parse(row.old_code_hashes) as string[]), row.code_hash].filter((hash) => hash !== codeHash);
    this.db
      .query("UPDATE signups SET code_hash = ?, old_code_hashes = ?, wrong_tries = 0, sent_at = ? WHERE id = ?")
      .run(codeHash, JSON.stringify(older.slice(-10)), this.now(), id);
  }

  /**
   * Lets this browser type the code of the sign-up, under a new token in place of its old
   * one; other browsers waiting for the same sign-up keep theirs.
   */
  private attach(signupId: number, previous: string | undefined): string {
    if (previous) this.db.query("DELETE FROM signup_browsers WHERE token_hash = ?").run(hashToken(previous));
    const token = newToken();
    this.db.query("INSERT INTO signup_browsers (token_hash, signup_id) VALUES (?, ?)").run(hashToken(token), signupId);
    return token;
  }
}
