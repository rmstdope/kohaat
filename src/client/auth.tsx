import { type ReactNode, createContext, startTransition, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { MeResponse, User } from "../shared/api";
import { api, onUnauthorized } from "./api";

interface Auth {
  /** Undefined while the session is being checked, null when logged out. */
  user: User | null | undefined;
  /** Whether an account can be made with email here. */
  emailLogin: boolean;
  /** Asks the server again who is logged in. */
  refresh(): Promise<void>;
  /**
   * `andThen` is drawn together with being logged out, so that a move elsewhere made there wins over
   * the way to the login page.
   */
  logout(andThen?: () => void): Promise<void>;
}

const AuthContext = createContext<Auth | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();
  const [emailLogin, setEmailLogin] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const result = await api<MeResponse>("GET", "/api/me");
      setUser(result.user);
      setEmailLogin(result.emailLogin);
    } catch {
      // A lost connection does not log anybody out.
      setUser((previous) => previous ?? null);
    }
  }, []);

  useEffect(() => {
    onUnauthorized(() => setUser(null));
    void refresh();
  }, [refresh]);

  const logout = useCallback(async (andThen?: () => void) => {
    await api("POST", "/api/logout", {});
    // The router moves in a transition; the user goes in the same one.
    startTransition(() => {
      setUser(null);
      andThen?.();
    });
  }, []);

  const value = useMemo(() => ({ user, emailLogin, refresh, logout }), [user, emailLogin, refresh, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return auth;
}
