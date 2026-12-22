import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { User } from "../shared/api";
import { api, onUnauthorized } from "./api";

interface Auth {
  /** Undefined while the session is being checked, null when logged out. */
  user: User | null | undefined;
  /** Asks the server again who is logged in. */
  refresh(): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<Auth | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();

  const refresh = useCallback(async () => {
    try {
      const result = await api<{ user: User | null }>("GET", "/api/me");
      setUser(result.user);
    } catch {
      // A lost connection does not log anybody out.
      setUser((previous) => previous ?? null);
    }
  }, []);

  useEffect(() => {
    onUnauthorized(() => setUser(null));
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await api("POST", "/api/logout", {});
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, refresh, logout }), [user, refresh, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return auth;
}
