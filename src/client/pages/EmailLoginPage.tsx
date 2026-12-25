import { type Ref, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import type { EmailLoginResponse } from "../../shared/api";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { draft } from "../signupDraft";
import { texts } from "../texts";
import { PasswordField } from "./PasswordField";

export function EmailLoginPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState(draft.email);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  // After a failure the focus is in the password, once the button can be pressed again.
  useEffect(() => {
    if (error && !busy) passwordRef.current?.focus();
  }, [error, busy]);

  if (user) return <Navigate to="/quizzes" replace />;

  const submit = async () => {
    setError(undefined);
    setBusy(true);
    try {
      const answer = await api<EmailLoginResponse>("POST", "/api/email/login", { email, password });
      if (answer.next === "quizzes") {
        window.location.assign("/quizzes");
        return;
      }
      draft.email = answer.email;
      draft.password = password;
      await navigate("/login/email/code", { state: { unconfirmed: answer.unconfirmed } });
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  };

  return (
    <EmailLoginView
      email={email}
      password={password}
      error={error}
      busy={busy}
      passwordRef={passwordRef}
      onEmail={(value) => {
        setEmail(value);
        draft.email = value;
      }}
      onPassword={setPassword}
      onSubmit={() => void submit()}
      onForgot={() => void navigate("/login/email/forgot")}
      onCreate={() => {
        draft.password = "";
        void navigate("/login/email/new");
      }}
    />
  );
}

interface EmailLoginViewProps {
  email: string;
  password: string;
  error?: string;
  busy: boolean;
  passwordRef?: Ref<HTMLInputElement>;
  onEmail(value: string): void;
  onPassword(value: string): void;
  onSubmit(): void;
  onCreate(): void;
  onForgot(): void;
}

export function EmailLoginView(props: EmailLoginViewProps) {
  const { email, password, error, busy, passwordRef } = props;
  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <div className="card stack login">
        <h2>{texts.email.loginTitle}</h2>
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
          <label>
            {texts.email.email}
            <input
              type="email"
              name="email"
              autoComplete="username"
              autoFocus
              value={email}
              onChange={(event) => props.onEmail(event.target.value)}
            />
          </label>
          <PasswordField value={password} autoComplete="current-password" inputRef={passwordRef} onChange={props.onPassword} />
          <button type="submit" className="wide" disabled={busy}>
            {busy ? texts.email.loggingIn : texts.email.login}
          </button>
        </form>
        <p className="small-text">
          {texts.reset.forgot}{" "}
          <button type="button" className="linkish" onClick={props.onForgot}>
            {texts.reset.chooseNew}
          </button>
        </p>
        <p className="small-text">
          {texts.email.noAccount}{" "}
          <button type="button" className="linkish" onClick={props.onCreate}>
            {texts.email.createLink}
          </button>
        </p>
      </div>
      <p>
        <Link to="/login">{texts.email.back}</Link>
      </p>
    </main>
  );
}
