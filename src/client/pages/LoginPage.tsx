import { type FormEvent, useState } from "react";
import { Link, Navigate } from "react-router";
import { errorMessage } from "../api";
import { useAuth } from "../auth";
import { texts } from "../texts";

export function LoginPage() {
  const { user, login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/quizzes" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await login({ username, password });
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  };

  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <form className="card stack" onSubmit={(event) => void submit(event)}>
        <h2>{texts.login.title}</h2>
        <label>
          {texts.login.username}
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoFocus
            required
          />
        </label>
        <label>
          {texts.login.password}
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {texts.login.submit}
        </button>
      </form>
      <p>
        <Link to="/">{texts.login.back}</Link>
      </p>
    </main>
  );
}
