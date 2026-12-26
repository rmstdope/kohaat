/**
 * New passwords being asked for. Kept in memory only, so that an address typed here is never
 * stored; a restart ends them, and the person asks for a new code.
 *
 * An address without an account is treated in every way like one with, except that no code
 * can match it, so that nobody can find out who has an account.
 */
import type { PendingReset, User } from "../shared/api";
import { type Accounts, hashToken, newToken } from "./accounts";
import { HttpError } from "./http";
import type { Mailer } from "./mail";
import { type SendLimit, sendBooked } from "./sendLimit";
import { CODE_LIFETIME_MS, SIGNUP_LIFETIME_MS, newCode } from "./signups";

const MINUTE_MS = 60 * 1000;
/** From the right code until the new password has to be saved. */
const SAVE_WITHIN_MS = 30 * MINUTE_MS;
const WRONG_TRIES = 5;

/** The code last sent to an address, whoever asked for it. */
interface Code {
  hash: string;
  older: string[];
  wrongTries: number;
  sentAt: number;
  used: boolean;
}

/** A browser that asked, and what it has shown. */
interface Asker {
  email: string;
  createdAt: number;
  /** When it typed the right code. */
  provedAt?: number;
}

export class Resets {
  private readonly codes = new Map<string, Code>();
  /** By the hash of the browser's token. */
  private readonly askers = new Map<string, Asker>();

  constructor(
    private readonly accounts: Accounts,
    private readonly mailer: Mailer | undefined,
    private readonly now: () => number,
    private readonly limit: SendLimit,
  ) {}

  /** Forgets what is a day old. */
  sweep(): void {
    const oldest = this.now() - SIGNUP_LIFETIME_MS;
    for (const [email, code] of this.codes) if (code.sentAt <= oldest) this.codes.delete(email);
    for (const [key, asker] of this.askers) if (asker.createdAt <= oldest) this.askers.delete(key);
  }

  /**
   * Sends a code, unless the one sent within the last minute still works. `token` is what
   * this browser already had; the returned one is what it holds from now on.
   */
  async start(email: string, token: string | undefined, place: string): Promise<string> {
    const code = this.codes.get(email);
    if (!code || !this.justSent(code)) {
      // Another kind of code went to the address just now; trying again shortly works.
      if (!(await this.send(email, place))) throw new HttpError(502, "mail-failed");
    }
    this.cancel(token);
    const next = newToken();
    this.askers.set(hashToken(next), { email, createdAt: this.now() });
    return next;
  }

  pending(token: string | undefined): PendingReset | undefined {
    const asker = this.asker(token);
    if (!asker) return undefined;
    const { email, provedAt } = asker;
    if (provedAt === undefined) return { email, stage: "code" };
    return { email, stage: this.now() - provedAt < SAVE_WITHIN_MS ? "password" : "late" };
  }

  /**
   * A new code on request, unless the last one is less than a minute old. `waitMs` is
   * how long it is until another may be asked for.
   */
  async resend(token: string | undefined, place: string): Promise<{ sent: boolean; waitMs: number }> {
    const asker = this.require(token);
    const code = this.codes.get(asker.email);
    if (code && this.justSent(code)) return { sent: false, waitMs: MINUTE_MS - (this.now() - code.sentAt) };
    const sent = await this.send(asker.email, place);
    return { sent, waitMs: MINUTE_MS };
  }

  /** The right code lets this browser choose a password. */
  confirm(token: string | undefined, typed: string): void {
    const asker = this.require(token);
    const code = this.codes.get(asker.email);
    if (!code) throw new HttpError(400, "code-expired");
    const hash = hashToken(typed.replace(/\D/g, ""));
    if (code.used) throw new HttpError(400, "code-expired");
    if (code.wrongTries >= WRONG_TRIES) throw new HttpError(400, "code-locked");
    if (this.now() - code.sentAt >= CODE_LIFETIME_MS) throw new HttpError(400, "code-expired");
    if (code.older.includes(hash)) throw new HttpError(400, "code-expired");
    if (hash !== code.hash) {
      code.wrongTries++;
      throw new HttpError(400, code.wrongTries >= WRONG_TRIES ? "code-locked" : "code-wrong");
    }
    code.used = true;
    asker.provedAt = this.now();
  }

  async save(token: string | undefined, password: string): Promise<{ user: User; disconnected: boolean }> {
    this.requireProved(token);
    const passwordHash = await Bun.password.hash(password);
    // Asked again: it may have been saved or given up while the password was hashed.
    const asker = this.requireProved(token);
    const saved = this.accounts.resetPassword(asker.email, passwordHash);
    if (!saved) throw new HttpError(404, "reset-gone");
    // Whoever else was about to choose a password for this account starts over.
    for (const [key, other] of this.askers) if (other.email === asker.email) this.askers.delete(key);
    return saved;
  }

  /** The person went back: nothing has changed, and the next time takes a new code. */
  cancel(token: string | undefined): void {
    if (token) this.askers.delete(hashToken(token));
  }

  // Internals

  /**
   * Mails a new code, or the word that there is no account. False when a mail went to the
   * address within the last minute.
   */
  private async send(email: string, place: string): Promise<boolean> {
    const last = this.codes.get(email);
    // A code that no longer works may be replaced without waiting out the minute it was sent
    // in. Only then: later, a mail within the minute is another, and skipping it would tell
    // that there is an account.
    const dead = last !== undefined && this.now() - last.sentAt < MINUTE_MS && (last.used || last.wrongTries >= WRONG_TRIES);
    const booking = this.limit.book(email, place, this.now(), dead);
    if (booking === "too-many") throw new HttpError(429, "too-many-codes");
    if (booking === "too-soon") return false;
    const known = this.accounts.hasAccount(email);
    const typed = newCode();
    await sendBooked(booking, this.mailer, (mailer) =>
      known ? mailer.sendResetCode(email, typed) : mailer.sendNoAccount(email),
    );
    // Without an account the hash is of something that was never sent and cannot be typed.
    const hash = hashToken(known ? typed : newToken());
    // Read again: another code may have been sent while this one was on its way.
    const older = this.codes.get(email);
    this.codes.set(email, {
      hash,
      older: older ? [...older.older, older.hash].filter((old) => old !== hash).slice(-10) : [],
      wrongTries: 0,
      sentAt: this.now(),
      used: false,
    });
    return true;
  }

  private justSent(code: Code): boolean {
    return this.now() - code.sentAt < MINUTE_MS && !code.used && code.wrongTries < WRONG_TRIES;
  }

  private asker(token: string | undefined): Asker | undefined {
    const asker = token ? this.askers.get(hashToken(token)) : undefined;
    return asker && asker.createdAt > this.now() - SIGNUP_LIFETIME_MS ? asker : undefined;
  }

  private require(token: string | undefined): Asker {
    const asker = this.asker(token);
    if (!asker) throw new HttpError(404, "reset-gone");
    return asker;
  }

  private requireProved(token: string | undefined): Asker {
    const asker = this.require(token);
    if (asker.provedAt === undefined) throw new HttpError(404, "reset-gone");
    if (this.now() - asker.provedAt >= SAVE_WITHIN_MS) throw new HttpError(400, "reset-late");
    return asker;
  }
}
