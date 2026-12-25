import { useCallback, useEffect, useRef, useState } from "react";
import { CLOSE_GAME_NOT_FOUND, CLOSE_LOGGED_OUT } from "../shared/protocol";

export type Send = (command: unknown) => void;

interface Handlers<Message> {
  /** Called on every (re)connection, before any message arrives. */
  onOpen?(send: Send): void;
  onMessage(message: Message, send: Send): void;
  /** The server says there is no such game; no further attempts are made. */
  onGameNotFound?(): void;
  /** The server says this screen's login has ended; no further attempts are made. */
  onLoggedOut?(): void;
}

/**
 * A WebSocket to a game that reconnects by itself with backoff. Dropped
 * connections are normal: the reverse proxy closes them whenever it reloads,
 * and phones drop them when the screen locks.
 *
 * Pass `enabled: false` to stay disconnected, and call `stop` once the
 * connection should end for good.
 */
export function useGameSocket<Message>(pin: string, role: "host" | "player", enabled: boolean, handlers: Handlers<Message>) {
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<WebSocket | undefined>(undefined);
  const stoppedRef = useRef(false);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const send = useCallback<Send>((command) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(command));
  }, []);

  const stop = useCallback(() => {
    stoppedRef.current = true;
    socketRef.current?.close();
  }, []);

  useEffect(() => {
    if (!enabled) return;
    stoppedRef.current = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let disposed = false;

    const connect = () => {
      const scheme = location.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(`${scheme}//${location.host}/ws?pin=${pin}&role=${role}`);
      socketRef.current = socket;

      socket.onopen = () => {
        attempt = 0;
        setConnected(true);
        handlersRef.current.onOpen?.(send);
      };
      socket.onmessage = (event) => {
        handlersRef.current.onMessage(JSON.parse(String(event.data)) as Message, send);
      };
      socket.onclose = (event) => {
        if (socketRef.current === socket) socketRef.current = undefined;
        if (disposed) return;
        setConnected(false);
        if (event.code === CLOSE_GAME_NOT_FOUND) {
          handlersRef.current.onGameNotFound?.();
          return;
        }
        if (event.code === CLOSE_LOGGED_OUT) {
          handlersRef.current.onLoggedOut?.();
          return;
        }
        if (stoppedRef.current) return;
        retryTimer = setTimeout(connect, Math.min(250 * 2 ** attempt++, 4000));
      };
    };

    connect();
    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      socketRef.current?.close();
      socketRef.current = undefined;
    };
  }, [pin, role, enabled, send]);

  return { connected, send, stop };
}
