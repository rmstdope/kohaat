import { type Ref, useEffect, useId, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { type SignupInput, type SignupProblems, signupProblems } from "../../shared/signup";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { draft } from "../signupDraft";
import { texts } from "../texts";
import { PasswordField } from "./PasswordField";

type Field = keyof SignupInput;
const FIELDS: Field[] = ["name", "email", "password"];

export function SignupPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  /** "Ändra den" on the code page: back to what was typed, to change the address. */
  const change = (useLocation().state as { change?: boolean } | null)?.change === true;
  // A typed password is only kept when changing the address, never when going back.
  const [input, setInput] = useState<SignupInput>(() => ({
    name: draft.name,
    email: draft.email,
    password: change ? draft.password : "",
  }));
  const [problems, setProblems] = useState<SignupProblems>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  /** Where the focus is to go after the next drawing. */
  const [focus, setFocus] = useState<Field | "submit">();
  const fields = {
    name: useRef<HTMLInputElement>(null),
    email: useRef<HTMLInputElement>(null),
    password: useRef<HTMLInputElement>(null),
    submit: useRef<HTMLButtonElement>(null),
  };

  useEffect(() => {
    if (!focus || busy) return;
    fields[focus].current?.focus();
    setFocus(undefined);
  }, [focus, busy]);

  if (user) return <Navigate to="/quizzes" replace />;

  const submit = async () => {
    const found = signupProblems(input);
    setProblems(found);
    setError(undefined);
    const first = FIELDS.find((field) => found[field]);
    if (first) {
      setFocus(first);
      return;
    }
    setBusy(true);
    try {
      await api("POST", "/api/email/signup", input);
      Object.assign(draft, input);
      await navigate("/login/email/code");
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
      setFocus("submit");
    }
  };

  return (
    <SignupView
      {...input}
      problems={problems}
      error={error}
      busy={busy}
      focusEmail={change}
      refs={fields}
      onChange={(field, value) => {
        setInput((previous) => ({ ...previous, [field]: value }));
        if (field !== "password") draft[field] = value;
      }}
      onSubmit={() => void submit()}
      onBack={() => {
        draft.password = "";
      }}
    />
  );
}

interface SignupViewProps extends SignupInput {
  problems: SignupProblems;
  error?: string;
  busy: boolean;
  focusEmail?: boolean;
  refs?: Record<Field, Ref<HTMLInputElement>> & { submit: Ref<HTMLButtonElement> };
  onChange(field: Field, value: string): void;
  onSubmit(): void;
  onBack(): void;
}

export function SignupView(props: SignupViewProps) {
  const { name, email, password, problems, error, busy, focusEmail, refs } = props;
  const { email: words } = texts;
  const id = useId();
  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <div className="card stack login">
        <h2>{words.signupTitle}</h2>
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
            <label htmlFor={`${id}-name`}>{words.name}</label>
            <input
              id={`${id}-name`}
              ref={refs?.name}
              name="name"
              autoComplete="name"
              autoFocus={!focusEmail}
              value={name}
              aria-invalid={problems.name ? true : undefined}
              aria-describedby={`${id}-name-hint`}
              onChange={(event) => props.onChange("name", event.target.value)}
            />
            <span className="hint" id={`${id}-name-hint`}>
              {words.nameHint}
            </span>
            <div className="row-status" role="alert">
              {problems.name && <p className="problem">{words.problems.name[problems.name]}</p>}
            </div>
          </div>
          <div className="field">
            <label htmlFor={`${id}-email`}>{words.email}</label>
            <input
              id={`${id}-email`}
              ref={refs?.email}
              type="email"
              name="email"
              autoComplete="username"
              autoFocus={focusEmail}
              value={email}
              aria-invalid={problems.email ? true : undefined}
              aria-describedby={`${id}-email-hint`}
              onChange={(event) => props.onChange("email", event.target.value)}
            />
            <span className="hint" id={`${id}-email-hint`}>
              {words.emailHint}
            </span>
            <div className="row-status" role="alert">
              {problems.email && <p className="problem">{words.problems.email[problems.email]}</p>}
            </div>
          </div>
          <PasswordField
            value={password}
            autoComplete="new-password"
            hint={words.passwordHint}
            problem={problems.password && words.problems.password[problems.password]}
            inputRef={refs?.password}
            onChange={(value) => props.onChange("password", value)}
          />
          <button type="submit" className="wide" ref={refs?.submit} disabled={busy}>
            {busy ? words.sending : words.create}
          </button>
        </form>
        <p className="small-text">
          <Link to="/privacy">{texts.privacy.title}</Link>
        </p>
      </div>
      <p>
        <Link to="/login/email" onClick={props.onBack}>
          {words.back}
        </Link>
      </p>
    </main>
  );
}
