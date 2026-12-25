import { type Ref, useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import type { PendingSignup } from "../../shared/api";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { draft } from "../signupDraft";
import { texts } from "../texts";
import { useCodeForm } from "./useCodeForm";

export function CodePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  /** Kept by the browser, so a reload has the same words. */
  const unconfirmed = (useLocation().state as { unconfirmed?: boolean } | null)?.unconfirmed === true;
  /** Undefined until the server has been asked, null when nothing is waiting here. */
  const [signup, setSignup] = useState<PendingSignup | null>();
  const form = useCodeForm<{ had: boolean }>({
    paths: { check: "/api/email/code", resend: "/api/email/resend" },
    gone: "signup-gone",
    onGone: () => signup && signUpAgain(signup),
  });
  const { error, setError } = form;

  useEffect(() => {
    api<{ signup: PendingSignup | null }>("GET", "/api/email/signup").then(
      (answer) => setSignup(answer.signup),
      (caught) => setError(errorMessage(caught)),
    );
  }, [setError]);

  /** Back to signing up with what was typed, to start over with a new code. */
  const signUpAgain = (pending: PendingSignup) => {
    draft.name ||= pending.name;
    draft.email = pending.email;
    void navigate("/login/email/new", { state: { change: true } });
  };

  if (user) return <Navigate to="/quizzes" replace />;
  if (signup === null) return <Navigate to="/login/email" replace />;
  if (signup === undefined) {
    return (
      <main className="centered" role="status">
        {error ? <p className="error">{error}</p> : texts.loading}
      </main>
    );
  }

  return (
    <CodeView
      email={signup.email}
      unconfirmed={unconfirmed}
      code={form.code}
      error={error}
      busy={form.busy}
      resent={form.resent}
      waiting={form.waiting}
      codeRef={form.codeRef}
      onCode={form.setCode}
      onSubmit={() => void form.submit(({ had }) => window.location.assign(had ? "/quizzes?had-account" : "/quizzes?welcome"))}
      onResend={() => void form.resend()}
      onChangeAddress={() => signUpAgain(signup)}
    />
  );
}

interface CodeViewProps {
  email: string;
  /** Came here by logging in to an account that was never confirmed. */
  unconfirmed?: boolean;
  /** What is said about the mail, around the address; the sign-up's words unless given. */
  sentence?: string[];
  /** Said when a new code has gone. */
  resentLine?: string;
  /** Where "Tillbaka" leads. */
  backTo?: string;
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
  const [before, after] = props.sentence ?? (unconfirmed ? words.codeUnconfirmed : words.codeSent);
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
          {resent && <p className="notice">{props.resentLine ?? words.resent}</p>}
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
        <Link to={props.backTo ?? "/login"}>{words.back}</Link>
      </p>
    </main>
  );
}
