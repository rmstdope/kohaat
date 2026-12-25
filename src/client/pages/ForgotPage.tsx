import { type Ref, useEffect, useId, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { isEmail } from "../../shared/signup";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { draft } from "../signupDraft";
import { texts } from "../texts";

/** Why somebody was sent back here: the password was not saved in time, or the request is gone. */
export interface ForgotState {
  why?: "late" | "gone";
}

export function ForgotPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const why = (useLocation().state as ForgotState | null)?.why;
  const [email, setEmail] = useState(draft.email);
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<string | undefined>(why && texts.errors[why === "late" ? "reset-late" : "reset-gone"]);
  const [busy, setBusy] = useState(false);
  /** Where the focus is to go after the next drawing. */
  const [focus, setFocus] = useState<"email" | "submit" | undefined>(why && "submit");
  const emailRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!focus || busy) return;
    (focus === "email" ? emailRef : submitRef).current?.focus();
    setFocus(undefined);
  }, [focus, busy]);

  if (user) return <Navigate to="/quizzes" replace />;

  const submit = async () => {
    setError(undefined);
    const wrong = !isEmail(email);
    setInvalid(wrong);
    if (wrong) {
      setFocus("email");
      return;
    }
    setBusy(true);
    try {
      await api("POST", "/api/email/reset", { email });
      draft.email = email;
      await navigate("/login/email/forgot/code");
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
      setFocus("submit");
    }
  };

  return (
    <ForgotView
      email={email}
      invalid={invalid}
      error={error}
      busy={busy}
      emailRef={emailRef}
      submitRef={submitRef}
      onEmail={(value) => {
        setEmail(value);
        draft.email = value;
      }}
      onSubmit={() => void submit()}
    />
  );
}

interface ForgotViewProps {
  email: string;
  /** The address is not one. */
  invalid?: boolean;
  error?: string;
  busy: boolean;
  emailRef?: Ref<HTMLInputElement>;
  submitRef?: Ref<HTMLButtonElement>;
  onEmail(value: string): void;
  onSubmit(): void;
}

export function ForgotView(props: ForgotViewProps) {
  const { email, invalid, error, busy } = props;
  const id = useId();
  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <div className="card stack login">
        <h2>{texts.reset.forgot}</h2>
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
          <div className="field">
            <label htmlFor={id}>{texts.email.email}</label>
            <input
              id={id}
              ref={props.emailRef}
              type="email"
              name="email"
              autoComplete="username"
              autoFocus
              value={email}
              aria-invalid={invalid ? true : undefined}
              aria-describedby={`${id}-hint`}
              onChange={(event) => props.onEmail(event.target.value)}
            />
            <span className="hint" id={`${id}-hint`}>
              {texts.reset.emailHint}
            </span>
            <div className="row-status" role="alert">
              {invalid && <p className="problem">{texts.email.problems.email.invalid}</p>}
            </div>
          </div>
          <button type="submit" className="wide" ref={props.submitRef} disabled={busy}>
            {busy ? texts.email.sending : texts.reset.send}
          </button>
        </form>
      </div>
      <p>
        <Link to="/login/email">{texts.email.back}</Link>
      </p>
    </main>
  );
}
