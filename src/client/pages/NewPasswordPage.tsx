import { type Ref, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import type { NewPasswordResponse } from "../../shared/api";
import { isPassword } from "../../shared/signup";
import { ApiError, api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { texts } from "../texts";
import type { ForgotState } from "./ForgotPage";
import { PasswordField } from "./PasswordField";
import { PendingPage, usePendingReset } from "./usePendingReset";

export function NewPasswordPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { reset, failure } = usePendingReset();
  const [password, setPassword] = useState("");
  const [short, setShort] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  // After something to correct or a failure the focus is in the password, once the button can be pressed again.
  useEffect(() => {
    if ((error || short) && !busy) passwordRef.current?.focus();
  }, [error, short, busy]);

  if (user) return <Navigate to="/quizzes" replace />;
  if (reset === null) return <Navigate to="/login/email/forgot" replace />;
  if (reset === undefined) return <PendingPage failure={failure} />;
  if (reset.stage === "code") return <Navigate to="/login/email/forgot/code" replace />;
  if (reset.stage === "late") return <Navigate to="/login/email/forgot" state={{ why: "late" } satisfies ForgotState} replace />;

  const submit = async () => {
    setError(undefined);
    const tooShort = !isPassword(password);
    setShort(tooShort);
    if (tooShort) {
      passwordRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const { disconnected } = await api<NewPasswordResponse>("POST", "/api/email/reset/password", { password });
      window.location.assign(disconnected ? "/quizzes?new-password=disconnected" : "/quizzes?new-password");
    } catch (caught) {
      if (caught instanceof ApiError && (caught.code === "reset-late" || caught.code === "reset-gone")) {
        const why = caught.code === "reset-late" ? "late" : "gone";
        void navigate("/login/email/forgot", { state: { why } satisfies ForgotState });
        return;
      }
      setError(errorMessage(caught));
      setBusy(false);
    }
  };

  return (
    <NewPasswordView
      email={reset.email}
      password={password}
      short={short}
      error={error}
      busy={busy}
      passwordRef={passwordRef}
      onPassword={setPassword}
      onSubmit={() => void submit()}
      // Given up: the next time takes a new code. Nothing is waited for.
      onBack={() => void api("POST", "/api/email/reset/cancel", {}).catch(() => {})}
    />
  );
}

interface NewPasswordViewProps {
  email: string;
  password: string;
  short?: boolean;
  error?: string;
  busy: boolean;
  passwordRef?: Ref<HTMLInputElement>;
  onPassword(value: string): void;
  onSubmit(): void;
  onBack(): void;
}

export function NewPasswordView(props: NewPasswordViewProps) {
  const { email, password, short, error, busy, passwordRef } = props;
  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <div className="card stack login">
        <h2>{texts.reset.passwordTitle}</h2>
        <div className="row-status" role="alert">
          {error && <p className="error">{error}</p>}
        </div>
        <form
          className="stack"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            props.onSubmit();
          }}
        >
          {/* Tells a password manager whose password this is. */}
          <input type="email" name="email" autoComplete="username" hidden value={email} readOnly />
          <PasswordField
            value={password}
            autoComplete="new-password"
            label={texts.reset.password}
            autoFocus
            hint={texts.email.passwordHint}
            problem={short ? texts.email.problems.password.short : undefined}
            inputRef={passwordRef}
            onChange={props.onPassword}
          />
          <button type="submit" className="wide" disabled={busy}>
            {busy ? texts.reset.saving : texts.reset.save}
          </button>
        </form>
      </div>
      <p>
        <Link to="/login/email" onClick={props.onBack}>
          {texts.email.back}
        </Link>
      </p>
    </main>
  );
}
