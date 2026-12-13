import { useEffect, useState } from "react";

export interface EchoState {
  connected: boolean;
  /** Round-trip time of the latest echo, in milliseconds. */
  roundTripMs?: number;
  /** Times the connection has been re-established after dropping. */
  reconnects: number;
}

/**
 * Keeps a WebSocket to /ws open, pings it every few seconds and reconnects
 * with backoff when it drops. The reverse proxy closes sockets whenever its
 * configuration is reloaded, so dropping is normal, not exceptional.
 */
export function useEchoSocket(): EchoState {
  const [state, setState] = useState<EchoState>({ connected: false, reconnects: 0 });

  useEffect(() => {
    let socket: WebSocket | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let everConnected = false;
    let disposed = false;

    const connect = () => {
      const scheme = location.protocol === "https:" ? "wss:" : "ws:";
      const current = new WebSocket(`${scheme}//${location.host}/ws`);
      socket = current;
      const ping = () => current.send(String(performance.now()));

      current.onopen = () => {
        attempt = 0;
        setState((previous) => ({
          ...previous,
          connected: true,
          reconnects: previous.reconnects + (everConnected ? 1 : 0),
        }));
        everConnected = true;
        ping();
        pingTimer = setInterval(ping, 5000);
      };
      current.onmessage = (event) => {
        const roundTripMs = Math.round(performance.now() - Number(event.data));
        setState((previous) => ({ ...previous, roundTripMs }));
      };
      current.onclose = () => {
        clearInterval(pingTimer);
        if (disposed) return;
        setState((previous) => ({ ...previous, connected: false }));
        retryTimer = setTimeout(connect, Math.min(250 * 2 ** attempt++, 5000));
      };
    };

    connect();
    return () => {
      disposed = true;
      clearInterval(pingTimer);
      clearTimeout(retryTimer);
      socket?.close();
    };
  }, []);

  return state;
}
