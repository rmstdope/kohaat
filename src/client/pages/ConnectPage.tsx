import { type Ref, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import type { ConnectRequest } from "../../shared/api";
import { ApiError, api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { forgetConnect, saveConnect } from "../connectDraft";
import { texts } from "../texts";

type Answer = "allow" | "deny";

/** Where an AI assistant sends a person: may it read their quizzes? */
export function ConnectPage() {
  const { ticket } = useParams();
  const [params] = useSearchParams();
  const { refresh, logout } = useAuth();
  const navigate = useNavigate();
  const [request, setRequest] = useState<ConnectRequest & { account: NonNullable<ConnectRequest["account"]> }>();
  const [failed, setFailed] = useState<"late" | "link" | undefined>(ticket ? undefined : params.get("error") === "link" ? "link" : "late");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<Answer>();
  const allowRef = useRef<HTMLButtonElement>(null);

  const fail = (caught: unknown): boolean => {
    if (!(caught instanceof ApiError) || caught.code !== "connect-late") return false;
    forgetConnect();
    setFailed("late");
    return true;
  };

  /** To the login page, which comes back here. */
  const logIn = async (name: string | null) => {
    saveConnect({ ticket: ticket!, name }, Date.now());
    await refresh();
    void navigate("/login", { replace: true });
  };

  useEffect(() => {
    if (!ticket) return;
    api<ConnectRequest>("GET", `/api/connect/${ticket}`).then(
      ({ account, ...asked }) => {
        if (!account) return void logIn(asked.name);
        forgetConnect();
        setRequest({ ...asked, account });
      },
      (caught) => {
        if (!fail(caught)) setError(errorMessage(caught));
      },
    );
  }, [ticket]);

  // After a failure the focus is on the button that was pressed.
  useEffect(() => {
    if (error && !busy) allowRef.current?.focus();
  }, [error, busy]);

  if (failed) return <ConnectFailed why={failed} />;
  if (!request) {
    return (
      <main className="centered" role="status">
        {error ? <p className="error">{error}</p> : texts.loading}
      </main>
    );
  }

  const answer = async (choice: Answer) => {
    setBusy(choice);
    setError(undefined);
    try {
      const { redirectTo } = await api<{ redirectTo: string }>("POST", `/api/connect/${ticket}/${choice}`, {});
      // The buttons stay as they are: the page is left, or a program takes over.
      window.location.assign(redirectTo);
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "unauthorized") return void logIn(request.name);
      if (!fail(caught)) setError(errorMessage(caught));
      setBusy(undefined);
    }
  };

  const switchAccount = async () => {
    saveConnect({ ticket: ticket!, name: request.name }, Date.now());
    try {
      await logout(() => void navigate("/login"));
    } catch (caught) {
      forgetConnect();
      setError(errorMessage(caught));
    }
  };

  return (
    <ConnectView
      {...request}
      busy={busy}
      error={error}
      allowRef={allowRef}
      onAllow={() => void answer("allow")}
      onDeny={() => void answer("deny")}
      onSwitch={() => void switchAccount()}
    />
  );
}

interface ConnectViewProps {
  name: string | null;
  /** The web address one is sent back to; null for a program on this computer. */
  destination: string | null;
  account: { name: string; email: string };
  busy?: Answer;
  error?: string;
  allowRef?: Ref<HTMLButtonElement>;
  onAllow(): void;
  onDeny(): void;
  onSwitch(): void;
}

export function ConnectView(props: ConnectViewProps) {
  const { destination, account, busy, error, allowRef } = props;
  const words = texts.connect;
  const name = props.name ?? texts.account.assistants.unnamed;
  const [before, after] = words.back;
  const list = (title: string, lines: string[], mark: string, kind: string) => (
    <div>
      <p className="address">{title}</p>
      <ul className="abilities">
        {lines.map((line) => (
          <li key={line}>
            <span className={kind} aria-hidden="true">
              {mark}
            </span>
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <div className="card stack login">
        <h2 className="address">{words.title(name)}</h2>
        <div className="row-status" role="alert">
          {error && <p className="error">{error}</p>}
        </div>
        {list(words.can(name), words.canDo, "✓", "good")}
        {list(words.cannot(name), words.cannotDo, "✕", "never")}
        <p className="address">
          {before}
          <strong>{destination ?? words.thisComputer}</strong>
          {after}
        </p>
        <p className="muted small-text address">
          {words.loggedInAs(account.name, account.email)}
          <button type="button" className="linkish" disabled={busy !== undefined} onClick={props.onSwitch}>
            {words.switchAccount}
          </button>
        </p>
        <div className="row">
          <button type="button" ref={allowRef} autoFocus disabled={busy !== undefined} onClick={props.onAllow}>
            {busy === "allow" ? words.allowing : words.allow}
          </button>
          <button type="button" className="quiet" disabled={busy !== undefined} onClick={props.onDeny}>
            {words.cancel}
          </button>
        </div>
        <p className="muted small-text">{words.later}</p>
      </div>
    </main>
  );
}

export function ConnectFailed({ why }: { why: "late" | "link" }) {
  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <div className="card stack login" role="alert">
        <h2>{texts.connect.failed}</h2>
        <p>{why === "late" ? texts.errors["connect-late"] : texts.connect.badLink}</p>
      </div>
      <p>
        <Link to="/">{texts.connect.toStart}</Link>
      </p>
    </main>
  );
}
