import { type Ref, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import type { ConnectRequest } from "../../shared/api";
import { ApiError, api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { forgetConnect, saveConnect } from "../connectDraft";
import { texts } from "../texts";

type Answer = "allow" | "deny";
type Pressed = Answer | "switch";

/** Where an AI assistant sends a person: may it read and change their quizzes? */
export function ConnectPage() {
  const { ticket } = useParams();
  const [params] = useSearchParams();
  const { refresh, logout } = useAuth();
  const navigate = useNavigate();
  const [request, setRequest] = useState<ConnectRequest & { account: NonNullable<ConnectRequest["account"]> }>();
  const [failed, setFailed] = useState<"late" | "link" | undefined>(ticket ? undefined : params.get("error") === "link" ? "link" : "late");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<Answer>();
  const [pressed, setPressed] = useState<Pressed>("allow");
  const buttons = {
    allow: useRef<HTMLButtonElement>(null),
    deny: useRef<HTMLButtonElement>(null),
    switch: useRef<HTMLButtonElement>(null),
  };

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

  const read = () =>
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

  useEffect(() => {
    if (ticket) void read();
  }, [ticket]);

  // After a failure the focus is on the button that was pressed.
  useEffect(() => {
    if (error && !busy) buttons[pressed].current?.focus();
  }, [error, busy]);

  if (failed) return <ConnectFailed why={failed} />;
  if (!request) {
    return (
      <main className="centered" role="status">
        {error ? (
          <>
            <p className="error">{error}</p>
            <p>
              <Link to="/">{texts.connect.toStart}</Link>
            </p>
          </>
        ) : (
          texts.loading
        )}
      </main>
    );
  }

  const answer = async (choice: Answer) => {
    setPressed(choice);
    setBusy(choice);
    setError(undefined);
    try {
      // The account shown is the one to be connected, or none is.
      const shown = { account: request.account.email };
      const { redirectTo } = await api<{ redirectTo: string }>("POST", `/api/connect/${ticket}/${choice}`, shown);
      // The buttons stay as they are: the page is left, or a program takes over.
      window.location.assign(redirectTo);
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "unauthorized") return void logIn(request.name);
      if (!fail(caught)) setError(errorMessage(caught));
      // Another tab may have logged in as somebody else: then show who it is now.
      if (caught instanceof ApiError && caught.code === "account-changed") await read();
      setBusy(undefined);
    }
  };

  const switchAccount = async () => {
    setPressed("switch");
    setError(undefined);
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
      buttonRefs={buttons}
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
  buttonRefs?: Record<Pressed, Ref<HTMLButtonElement>>;
  onAllow(): void;
  onDeny(): void;
  onSwitch(): void;
}

export function ConnectView(props: ConnectViewProps) {
  const { destination, account, busy, error, buttonRefs } = props;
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
          <button type="button" ref={buttonRefs?.switch} className="linkish" disabled={busy !== undefined} onClick={props.onSwitch}>
            {words.switchAccount}
          </button>
        </p>
        <div className="row">
          <button type="button" ref={buttonRefs?.allow} autoFocus disabled={busy !== undefined} onClick={props.onAllow}>
            {busy === "allow" ? words.allowing : words.allow}
          </button>
          <button type="button" ref={buttonRefs?.deny} className="quiet" disabled={busy !== undefined} onClick={props.onDeny}>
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
