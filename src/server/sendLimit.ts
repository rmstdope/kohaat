/**
 * Keeps the codes from being used to send lots of mail: at most one a minute and five an
 * hour to one address, and twenty an hour asked for from one place. Kept in memory.
 */
import { HttpError } from "./http";
import type { Mailer } from "./mail";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const PER_ADDRESS = 5;
const PER_PLACE = 20;

export type Refusal = "too-soon" | "too-many";

export interface Booking {
  release(): void;
}

export class SendLimit {
  private readonly sends = new Map<string, number[]>();

  /**
   * Books a send, or says why there may be none. `release` gives it back if it failed.
   * A code that no longer works may be replaced without waiting out the minute.
   */
  book(email: string, place: string, now: number, replacesDead = false): Booking | Refusal {
    // Before anything is looked up, so that no list still in use is dropped.
    if (this.sends.size > 10_000) this.prune(now);
    const toAddress = this.recent(`to:${email}`, now);
    const fromPlace = this.recent(`from:${place}`, now);
    if (toAddress.length >= PER_ADDRESS || fromPlace.length >= PER_PLACE) return "too-many";
    if (!replacesDead && toAddress.some((time) => now - time < MINUTE_MS)) return "too-soon";
    toAddress.push(now);
    fromPlace.push(now);
    return {
      release() {
        for (const times of [toAddress, fromPlace]) {
          const index = times.indexOf(now);
          if (index !== -1) times.splice(index, 1);
        }
      },
    };
  }

  /** The sends of the last hour under this key; the list kept is the one returned. */
  private recent(key: string, now: number): number[] {
    const times = this.sends.get(key) ?? [];
    while (times.length > 0 && now - times[0]! >= HOUR_MS) times.shift();
    this.sends.set(key, times);
    return times;
  }

  private prune(now: number): void {
    for (const [key, times] of this.sends) {
      if (times.every((time) => now - time >= HOUR_MS)) this.sends.delete(key);
    }
  }
}

/** Sends the mail a place was booked for; one that could not be sent does not count against the limit. */
export async function sendBooked(booking: Booking, mailer: Mailer | undefined, send: (mailer: Mailer) => Promise<void>): Promise<void> {
  try {
    if (!mailer) throw new Error("No mail service is set up");
    await send(mailer);
  } catch (error) {
    booking.release();
    console.error(error);
    throw new HttpError(502, "mail-failed");
  }
}
