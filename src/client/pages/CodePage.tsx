import { type Ref, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import type { PendingSignup } from "../../shared/api";
import { ApiError, api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { draft } from "../signupDraft";
import { texts } from "../texts";

export function CodePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  /** Kept by the browser, so a reload has the same words. */
  const unconfirmed = (useLocation().state as { unconfirmed?: boolean } | null)?.unconfirmed === true;
  /** Undefined until the server has been asked, null when nothing is waiting here. */
  const [signup, setSignup] = useState<PendingSignup | null>();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [resent, setResent] = useState(false);
  /** How long until a new code may be asked for. */
  const [waitMs, setWaitMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  /** A second press while one is under way does nothing. */
  const asking = useRef(false);
  /** Set once the code was right, while the next page is being fetched. */
  const [done, setDone] = useState(false);

  useEffect(() => {
    api<{ signup: PendingSignup | null }>("GET", "/api/email/signup").then(
      (answer) => setSignup(answer.signup),
      (caught) => setError(errorMessage(caught)),
    );
  }, []);

  useEffect(() => {
    if (waitMs <= 0) return;
    const timer = setTimeout(() => setWaitMs(0), waitMs);
    return () => clearTimeout(timer);
  }, [waitMs]);

  useEffect(() => {
    if (error && !busy) codeRef.current?.focus();
  }, [error, busy]);

  if (user) return <Navigate to="/quizzes" replace />;
  if (signup === null) return <Navigate to="/login/email" replace />;
  if (signup === undefined) {
    return (
      <main className="centered" role="status">
        {error ? <p className="error">{error}</p> : texts.loading}
      </main>
    );
  }

  /** Back to signing up with what was typed, to start over with a new code. */
  const signUpAgain = () => {
    draft.name ||= signup.name;
    draft.email = signup.email;
    void navigate("/login/email/new", { state: { change: true } });
  };

  const failed = (caught: unknown) => {
    if (caught instanceof ApiError && caught.code === "signup-gone") {
      signUpAgain();
      return;
    }
    setResent(false);
    setError(errorMessage(caught));
    // A code that works no longer may be replaced at once.
    if (caught instanceof ApiError && (caught.code === "code-locked" || caught.code === "code-expired")) setWaitMs(0);
  };

  const submit = async () => {
    setError(undefined);
    setBusy(true);
    try {
      const { had } = await api<{ had: boolean }>("POST", "/api/email/code", { code });
      setDone(true);
      window.location.assign(had ? "/quizzes?had-account" : "/quizzes?welcome");
    } catch (caught) {
      setCode("");
      failed(caught);
      setBusy(false);
    }
  };

  const resend = async () => {
    if (asking.current) return;
    asking.current = true;
    setError(undefined);
    try {
      const answer = await api<{ sent: boolean; waitMs: number }>("POST", "/api/email/resend", {});
      setResent(answer.sent);
      setWaitMs(answer.waitMs);
      codeRef.current?.focus();
    } catch (caught) {
      failed(caught);
    }
    asking.current = false;
  };

  return (
    <CodeView
      email={signup.email}
      unconfirmed={unconfirmed}
      code={code}
      error={error}
      busy={busy || done}
      resent={resent}
      waiting={waitMs > 0}
      codeRef={codeRef}
      onCode={setCode}
      onSubmit={() => void submit()}
      onResend={() => void resend()}
      onChangeAddress={signUpAgain}
    />
  );
}

interface CodeViewProps {
  email: string;
  /** Came here by logging in to an account that was never confirmed. */
  unconfirmed: boolean;
  code: string;
  error?: string;
  busy: boolean;
  resent: boolean;
  waiting: boolean;
  codeRef?: Ref<HTMLInputElement>;
  onCode(value: string): void;
  onSubmit(): void;
  onResend(): void;
  onChangeAddress(): void;
}

export function CodeView(props: CodeViewProps) {
  const { email, unconfirmed, code, error, busy, resent, waiting, codeRef } = props;
  const { email: words } = texts;
  const [before, after] = unconfirmed ? words.codeUnconfirmed : words.codeSent;
  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <div className="card stack login">
        <h2>{words.codeTitle}</h2>
        <p className="address">
          {before}
          <strong>{email}</strong>
          {after}
        </p>
        <div className="row-status" role="alert">
          {error && <p className="error">{error}</p>}
        </div>
        <div className="row-status" role="status">
          {resent && <p className="notice">{words.resent}</p>}
        </div>
        <form
          className="stack"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            props.onSubmit();
          }}
        >
          <label>
            {words.code}
            <input
              ref={codeRef}
              className="code-input"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onChange={(event) => props.onCode(event.target.value)}
            />
          </label>
          <button type="submit" className="wide" disabled={busy}>
            {words.proceed}
          </button>
        </form>
        <p className="small-text" role="status">
          {waiting ? (
            words.noMailWait
          ) : (
            <>
              {words.noMail}
              <button type="button" className="linkish" onClick={props.onResend}>
                {words.resend}
              </button>
              .
            </>
          )}
        </p>
        <p className="small-text">
          {words.wrongAddress}
          <button type="button" className="linkish" onClick={props.onChangeAddress}>
            {words.changeAddress}
          </button>
          .
        </p>
      </div>
      <p>
        <Link to="/login">{words.back}</Link>
      </p>
    </main>
  );
}
