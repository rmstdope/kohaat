/**
 * Allows `limit` attempts per key in each fixed window. Kept in memory: a
 * restart forgives everyone, which is fine for slowing down guessing.
 */
export class RateLimiter {
  private readonly windows = new Map<string, { startedAt: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Records an attempt and tells whether it is allowed. */
  attempt(key: string, now: number): boolean {
    if (this.windows.size > 10_000) this.prune(now);
    const window = this.windows.get(key);
    if (!window || now - window.startedAt >= this.windowMs) {
      this.windows.set(key, { startedAt: now, count: 1 });
      return true;
    }
    window.count += 1;
    return window.count <= this.limit;
  }

  /** Whether the key has used up its attempts, without recording a new one. */
  exceeded(key: string, now: number): boolean {
    const window = this.windows.get(key);
    return window !== undefined && now - window.startedAt < this.windowMs && window.count >= this.limit;
  }

  reset(key: string): void {
    this.windows.delete(key);
  }

  private prune(now: number): void {
    for (const [key, window] of this.windows) {
      if (now - window.startedAt >= this.windowMs) this.windows.delete(key);
    }
  }
}
