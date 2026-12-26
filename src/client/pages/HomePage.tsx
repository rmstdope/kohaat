import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { PIN_LENGTH } from "../../shared/protocol";
import type { Status } from "../../shared/status";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { forgetConnect } from "../connectDraft";
import { texts } from "../texts";

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>();
  const [params, setParams] = useSearchParams();
  /** What is said after an account was deleted; it stays until the page is left, not in the address. */
  const [deleted, setDeleted] = useState<string>();

  // Coming here gives up a connecting that a login was on the way to.
  useEffect(() => forgetConnect(), []);

  useEffect(() => {
    if (!params.has("deleted")) return;
    setDeleted(texts.home.deleted(params.get("deleted") !== "none"));
    setParams({}, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    api<Status>("GET", "/api/status").then(setStatus, () => undefined);
  }, []);

  const join = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api("GET", `/api/games/${pin}`);
      void navigate(`/play/${pin}`);
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  };

  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <p className="tagline">{texts.tagline}</p>
      <div role="status">{deleted && <p className="notice">{deleted}</p>}</div>
      <form className="card stack" onSubmit={(event) => void join(event)}>
        <label>
          {texts.home.pin}
          <input
            className="pin-input"
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
            inputMode="numeric"
            autoComplete="off"
            placeholder="123456"
            autoFocus
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || pin.length !== PIN_LENGTH}>
          {texts.home.join}
        </button>
      </form>
      <p>{user ? <Link to="/quizzes">{texts.home.toQuizzes}</Link> : <Link to="/login">{texts.home.login}</Link>}</p>
      {status && <p className="muted small-print">{texts.home.version(status.revision.slice(0, 7))}</p>}
      <p className="small-print">
        <Link to="/privacy">{texts.privacy.title}</Link>
      </p>
    </main>
  );
}
