/**
 * The AI assistants a creator has let in. A connection lasts until it is disconnected, the
 * password changes or the account is deleted. Those let in before assistants could change
 * anything can still only read. It works with a short-lived access token and
 * gets new ones with a refresh token, which is replaced every time; only hashes are stored.
 *
 * The codes that start a connection are kept in memory: a restart ends them, and the
 * assistant is let in again.
 */
import type { Database } from "bun:sqlite";
import type { AssistantConnection } from "../shared/api";
import { type Accounts, hashToken, newToken } from "./accounts";
import { challengeFor } from "./google";

export const CODE_LIFETIME_MS = 10 * 60 * 1000;
export const ACCESS_LIFETIME_MS = 60 * 60 * 1000;
/** A replaced refresh token works this long, for an assistant that did not get the answer. */
const RETRY_MS = 60 * 1000;
/** How long a replaced refresh token is remembered, to notice that somebody else has it. */
const REMEMBERED_MS = 30 * 24 * 60 * 60 * 1000;

/** What a person allowed. */
export interface Grant {
  userId: number;
  /** As the assistant calls itself. */
  name: string | null;
  clientId: string;
  redirectUri: string;
  /** PKCE: only who has the verifier behind this can use the code. */
  challenge: string;
}

export interface Tokens {
  access: string;
  refresh: string;
}

interface Code extends Grant {
  expiresAt: number;
  /** The password when it was allowed: a new one voids the code. */
  passwordHash: string;
}

export class Connections {
  /** By the hash of the code. */
  private readonly codes = new Map<string, Code>();

  constructor(
    private readonly db: Database,
    private readonly accounts: Accounts,
    private readonly now: () => number,
  ) {}

  issueCode(grant: Grant): string {
    for (const [key, code] of this.codes) if (code.expiresAt <= this.now()) this.codes.delete(key);
    const passwordHash = this.accounts.passwordHash(grant.userId) ?? "";
    const code = newToken();
    this.codes.set(hashToken(code), { ...grant, passwordHash, expiresAt: this.now() + CODE_LIFETIME_MS });
    return code;
  }

  /** Trades a code, once, for a new connection's tokens. */
  redeem(code: string, request: { clientId: string; redirectUri: string | null; verifier: string }): Tokens | undefined {
    const key = hashToken(code);
    const grant = this.codes.get(key);
    this.codes.delete(key);
    if (!grant || grant.expiresAt <= this.now()) return undefined;
    if (grant.clientId !== request.clientId) return undefined;
    // OAuth 2.1 no longer asks for the address here; one that is sent has to be the same.
    if (request.redirectUri !== null && request.redirectUri !== grant.redirectUri) return undefined;
    if (challengeFor(request.verifier) !== grant.challenge) return undefined;
    if (this.accounts.passwordHash(grant.userId) !== grant.passwordHash) return undefined;
    return this.db.transaction(() => {
      // The same client id is all there is to tell that it is the same assistant (two
      // installations that register alike share it): its line that could only read is replaced.
      this.db.query("DELETE FROM connections WHERE user_id = ? AND client_id = ? AND can_change = 0").run(grant.userId, grant.clientId);
      const { id } = this.db
        .query("INSERT INTO connections (user_id, client_id, name, created_at, can_change) VALUES (?, ?, ?, ?, 1) RETURNING id")
        .get(grant.userId, grant.clientId, grant.name, this.now()) as { id: number };
      return this.issueTokens(id);
    })();
  }

  refresh(token: string, clientId: string): Tokens | undefined {
    return this.db.transaction(() => {
      const hash = hashToken(token);
      const row = this.db
        .query(
          `SELECT connection_id, used_at FROM connection_tokens JOIN connections ON connections.id = connection_id
           WHERE token_hash = ? AND kind = 'refresh' AND client_id = ?`,
        )
        .get(hash, clientId) as { connection_id: number; used_at: number | null } | null;
      if (!row) return undefined;
      if (row.used_at !== null && this.now() - row.used_at > RETRY_MS) {
        // Two hold the same token, so one of them should not: nobody keeps reading.
        this.db.query("DELETE FROM connections WHERE id = ?").run(row.connection_id);
        return undefined;
      }
      this.db.query("UPDATE connection_tokens SET used_at = COALESCE(used_at, ?) WHERE token_hash = ?").run(this.now(), hash);
      return this.issueTokens(row.connection_id);
    })();
  }

  /** Whose connection an access token belongs to, and what it may do. */
  authenticate(token: string): { connectionId: number; userId: number; clientId: string; expiresAt: number; canChange: boolean } | undefined {
    const row = this.db
      .query(
        `SELECT connections.id, user_id, client_id, can_change, expires_at FROM connection_tokens
         JOIN connections ON connections.id = connection_id WHERE token_hash = ? AND kind = 'access' AND expires_at > ?`,
      )
      .get(hashToken(token), this.now()) as { id: number; user_id: number; client_id: string; can_change: number; expires_at: number } | null;
    if (!row) return undefined;
    const { id: connectionId, user_id: userId, client_id: clientId, expires_at: expiresAt, can_change } = row;
    return { connectionId, userId, clientId, expiresAt, canChange: can_change === 1 };
  }

  used(connectionId: number): void {
    this.db.query("UPDATE connections SET last_used_at = ? WHERE id = ?").run(this.now(), connectionId);
  }

  /** The newest first. */
  list(userId: number): AssistantConnection[] {
    const rows = this.db
      .query(
        `SELECT id, name, created_at AS connectedAt, last_used_at AS lastUsedAt, can_change AS canChange FROM connections
         WHERE user_id = ? ORDER BY created_at DESC, id DESC`,
      )
      .all(userId) as (Omit<AssistantConnection, "canChange"> & { canChange: number })[];
    return rows.map((row) => ({ ...row, canChange: row.canChange === 1 }));
  }

  disconnect(userId: number, id: number): void {
    this.db.query("DELETE FROM connections WHERE id = ? AND user_id = ?").run(id, userId);
  }

  private issueTokens(connectionId: number): Tokens {
    this.db
      .query("DELETE FROM connection_tokens WHERE connection_id = ? AND (expires_at <= ? OR used_at <= ?)")
      .run(connectionId, this.now(), this.now() - REMEMBERED_MS);
    const tokens = { access: newToken(), refresh: newToken() };
    const insert = this.db.query("INSERT INTO connection_tokens (token_hash, connection_id, kind, expires_at) VALUES (?, ?, ?, ?)");
    insert.run(hashToken(tokens.access), connectionId, "access", this.now() + ACCESS_LIFETIME_MS);
    insert.run(hashToken(tokens.refresh), connectionId, "refresh", null);
    return tokens;
  }
}
