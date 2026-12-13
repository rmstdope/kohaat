import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Status } from "../../shared/status";
import { api } from "../api";
import { useAuth } from "../auth";
import { texts } from "../texts";
import { useEchoSocket } from "../useEchoSocket";

export function HomePage() {
  const { user } = useAuth();
  const [status, setStatus] = useState<Status>();
  const echo = useEchoSocket();

  useEffect(() => {
    api<Status>("GET", "/api/status").then(setStatus, () => undefined);
  }, []);

  return (
    <main className="centered">
      <h1 className="logo">Kohaat</h1>
      <p className="tagline">{texts.tagline}</p>
      <p>{texts.home.underConstruction}</p>
      <dl className="facts">
        <dt>{texts.status.revision}</dt>
        <dd>{status ? status.revision.slice(0, 12) : texts.loading}</dd>
        <dt>{texts.status.starts}</dt>
        <dd>{status ? status.starts : texts.loading}</dd>
        <dt>{texts.status.connection}</dt>
        <dd className={echo.connected ? "good" : "bad"}>
          {echo.connected ? texts.status.connected : texts.status.reconnecting}
        </dd>
        <dt>{texts.status.roundTrip}</dt>
        <dd>{echo.roundTripMs === undefined ? "–" : `${echo.roundTripMs} ms`}</dd>
        <dt>{texts.status.reconnects}</dt>
        <dd>{echo.reconnects}</dd>
      </dl>
      <p>
        {user ? (
          <Link to="/quizzes">{texts.home.toQuizzes}</Link>
        ) : (
          <Link to="/login">{texts.home.login}</Link>
        )}
      </p>
    </main>
  );
}
