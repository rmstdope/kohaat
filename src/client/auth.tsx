import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Credentials, User } from "../shared/api";
import { api } from "./api";

interface Auth {
  /** Undefined while the session is being checked, null when logged out. */
  user: User | null | undefined;
  login(credentials: Credentials): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<Auth | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();

  useEffect(() => {
    api<{ user: User | null }>("GET", "/api/me")
      .then((result) => setUser(result.user))
      .catch(() => setUser(null));
  }, []);

  const login = useCallback(async (credentials: Credentials) => {
    const result = await api<{ user: User }>("POST", "/api/login", credentials);
    setUser(result.user);
  }, []);

  const logout = useCallback(async () => {
    await api("POST", "/api/logout", {});
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, login, logout }), [user, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return auth;
}
