import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router";
import { MAX_USERNAME_LENGTH, MIN_PASSWORD_LENGTH, type User } from "../../shared/api";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { texts } from "../texts";

type Pending = { action: "password" | "delete"; userId: number };

export function AdminPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[]>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [pending, setPending] = useState<Pending>();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const load = useCallback(async () => {
    const result = await api<{ users: User[] }>("GET", "/api/users");
    setUsers(result.users);
  }, []);

  useEffect(() => {
    load().catch((caught) => setError(errorMessage(caught)));
  }, [load]);

  if (!me?.isAdmin) return <Navigate to="/quizzes" replace />;

  /** Runs a change, then reloads the list and shows the outcome. */
  const perform = async (change: () => Promise<unknown>, done: string) => {
    setError(undefined);
    setNotice(undefined);
    try {
      await change();
      await load();
      setNotice(done);
      setPending(undefined);
      return true;
    } catch (caught) {
      setError(errorMessage(caught));
      return false;
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const name = username.trim();
    if (await perform(() => api("POST", "/api/users", { username: name, password }), texts.admin.created(name))) {
      setUsername("");
      setPassword("");
    }
  };

  const changePassword = async (event: FormEvent, user: User) => {
    event.preventDefault();
    const changed = await perform(
      () => api("PUT", `/api/users/${user.id}/password`, { password: newPassword }),
      texts.admin.passwordChanged(user.username),
    );
    if (changed) setNewPassword("");
  };

  const open = (next: Pending) => {
    setNewPassword("");
    setError(undefined);
    setPending(next);
  };

  return (
    <>
      <h1>{texts.admin.title}</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      {users === undefined ? (
        <p>{texts.loading}</p>
      ) : (
        <ul className="rows">
          {users.map((user) => {
            const active = pending?.userId === user.id ? pending.action : undefined;
            return (
              <li key={user.id} className="card">
                <div className="row">
                  <strong>{user.username}</strong>
                  {user.isAdmin && <span className="badge">{texts.admin.adminBadge}</span>}
                  {user.id === me.id && <span className="muted">({texts.admin.you})</span>}
                  <span className="spacer" />
                  {/* The admin's password comes from the server's environment. */}
                  {!user.isAdmin && (
                    <button type="button" className="quiet" onClick={() => open({ action: "password", userId: user.id })}>
                      {texts.admin.resetPassword}
                    </button>
                  )}
                  {user.id !== me.id && (
                    <button
                      type="button"
                      className="quiet danger"
                      onClick={() => open({ action: "delete", userId: user.id })}
                    >
                      {texts.admin.delete}
                    </button>
                  )}
                </div>
                {active === "password" && (
                  <form className="row" onSubmit={(event) => void changePassword(event, user)}>
                    <label className="grow">
                      {texts.admin.newPassword}
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(event) => setNewPassword(event.target.value)}
                        minLength={MIN_PASSWORD_LENGTH}
                        autoComplete="new-password"
                        autoFocus
                        required
                      />
                    </label>
                    <button type="submit">{texts.admin.save}</button>
                    <button type="button" className="quiet" onClick={() => setPending(undefined)}>
                      {texts.admin.cancel}
                    </button>
                  </form>
                )}
                {active === "delete" && (
                  <div className="row">
                    <span>{texts.admin.confirmDelete(user.username)}</span>
                    <span className="spacer" />
                    <button
                      type="button"
                      className="danger"
                      onClick={() =>
                        void perform(() => api("DELETE", `/api/users/${user.id}`), texts.admin.deleted(user.username))
                      }
                    >
                      {texts.admin.confirmYes}
                    </button>
                    <button type="button" className="quiet" onClick={() => setPending(undefined)}>
                      {texts.admin.cancel}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <form className="card stack" onSubmit={(event) => void create(event)}>
        <h2>{texts.admin.newAccount}</h2>
        <label>
          {texts.login.username}
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            maxLength={MAX_USERNAME_LENGTH}
            required
          />
        </label>
        <label>
          {texts.login.password}
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete="new-password"
            required
          />
          <small className="muted">{texts.admin.passwordHint}</small>
        </label>
        <button type="submit">{texts.admin.create}</button>
      </form>
    </>
  );
}
