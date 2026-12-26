/**
 * Where a login is on the way to: somebody who has to log in before an assistant can be let
 * in comes back to the page that asks. Kept in the tab, through the trip to Google.
 */
const KEY = "kohaat.connect";
/** As long as the server waits. */
const LIFETIME_MS = 60 * 60 * 1000;

export interface ConnectDraft {
  ticket: string;
  name: string | null;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** None where a browser refuses it, or there is no browser. */
function tabStorage(): Store | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

export function saveConnect(draft: ConnectDraft, now: number, storage = tabStorage()): void {
  storage?.setItem(KEY, JSON.stringify({ ...draft, savedAt: now }));
}

export function readConnect(now: number, storage = tabStorage()): ConnectDraft | undefined {
  const kept = storage?.getItem(KEY);
  if (!kept) return undefined;
  const { ticket, name, savedAt } = JSON.parse(kept) as ConnectDraft & { savedAt: number };
  return now - savedAt < LIFETIME_MS ? { ticket, name } : undefined;
}

export function forgetConnect(storage = tabStorage()): void {
  storage?.removeItem(KEY);
}
