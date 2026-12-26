import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../auth";
import { readConnect } from "../connectDraft";
import { draft } from "../signupDraft";
import { texts } from "../texts";

/** What the server said when it sent the person back without logging in. */
export function loginError(code: string | null): string | undefined {
  if (code === "google") return texts.login.failed;
  if (code === "rate-limited") return texts.errors["rate-limited"];
  return undefined;
}

export function LoginPage() {
  const { user, emailLogin } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const code = params.get("error");
  /** The assistant somebody is logging in to connect. */
  const [connecting] = useState(() => {
    const draft = readConnect(Date.now());
    return draft && (draft.name ?? texts.account.assistants.unnamed);
  });

  // Filled in after the first drawing, so that a screen reader reads it out. The
  // address does not keep it, so a reload or coming back shows the page as usual.
  useEffect(() => {
    if (code === null) return;
    setError(loginError(code));
    setParams({}, { replace: true });
  }, [code, setParams]);

  // Coming back with the browser's back button shows the page as it was left.
  useEffect(() => {
    const back = () => setBusy(false);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  if (user) return <Navigate to="/quizzes" replace />;

  return (
    <LoginView
      busy={busy}
      error={error}
      connecting={connecting}
      onContinue={() => {
        setBusy(true);
        setError(undefined);
        window.location.assign("/api/auth/google");
      }}
      onEmail={
        emailLogin
          ? () => {
              draft.password = "";
              void navigate("/login/email");
            }
          : undefined
      }
    />
  );
}

interface LoginViewProps {
  busy: boolean;
  error?: string;
  /** The assistant this login is on the way to connecting. */
  connecting?: string;
  onContinue(): void;
  /** Left out where no mail can be sent, and then email is not offered. */
  onEmail?(): void;
}

export function LoginView({ busy, error, connecting, onContinue, onEmail }: LoginViewProps) {
  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <div className="card stack login">
        <h2>{texts.login.title}</h2>
        {connecting && <p>{texts.connect.login(connecting)}</p>}
        <div className="row-status" role="alert">
          {error && <p className="error">{error}</p>}
        </div>
        <button type="button" className="google-button" disabled={busy} autoFocus onClick={onContinue}>
          <GoogleMark />
          {busy ? texts.login.opening : texts.login.google}
        </button>
        {onEmail && (
          <button type="button" className="quiet wide" onClick={onEmail}>
            {texts.email.continue}
          </button>
        )}
        <p className="muted small-text">{texts.login.explanation}</p>
        <p className="small-text">
          <Link to="/privacy">{texts.privacy.title}</Link>
        </p>
      </div>
      <p>
        <Link to="/">{texts.login.back}</Link>
      </p>
    </main>
  );
}

/** Google's own mark, in Google's own colours, as their sign-in buttons must show it. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
