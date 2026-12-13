import { useEffect, useState } from "react";
import type { Status } from "../shared/status";
import { texts } from "./texts";
import { useEchoSocket } from "./useEchoSocket";

export function App() {
  const [status, setStatus] = useState<Status>();
  const echo = useEchoSocket();

  useEffect(() => {
    void fetch("/api/status")
      .then((response) => response.json() as Promise<Status>)
      .then(setStatus);
  }, []);

  return (
    <main>
      <h1>Kohaat</h1>
      <p className="tagline">{texts.tagline}</p>
      <p>{texts.skeletonNotice}</p>
      <dl>
        <dt>{texts.revision}</dt>
        <dd>{status ? status.revision.slice(0, 12) : texts.loading}</dd>
        <dt>{texts.starts}</dt>
        <dd>{status ? status.starts : texts.loading}</dd>
        <dt>{texts.connection}</dt>
        <dd className={echo.connected ? "good" : "bad"}>
          {echo.connected ? texts.connected : texts.reconnecting}
        </dd>
        <dt>{texts.roundTrip}</dt>
        <dd>{echo.roundTripMs === undefined ? "–" : `${echo.roundTripMs} ms`}</dd>
        <dt>{texts.reconnects}</dt>
        <dd>{echo.reconnects}</dd>
      </dl>
    </main>
  );
}
