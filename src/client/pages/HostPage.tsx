import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import type { GameInfo, HostMessage } from "../../shared/protocol";
import type { HostView, QuestionView, Standing } from "../../shared/views";
import { ApiError, api } from "../api";
import { useAuth } from "../auth";
import { CountdownBar, CountdownNumber, deadlineFrom } from "../game/Countdown";
import { ANSWER_LETTERS, answerClass } from "../game/answers";
import { imageUrl } from "../image";
import { texts } from "../texts";
import { type Send, useGameSocket } from "../useGameSocket";

type Access = "checking" | "allowed" | "not-host" | "not-found";

export function HostPage() {
  const pin = useParams().pin ?? "";
  const { user } = useAuth();
  const [access, setAccess] = useState<Access>("checking");
  const [view, setView] = useState<HostView>();

  useEffect(() => {
    if (!user) return;
    api<GameInfo>("GET", `/api/games/${pin}`)
      .then((info) => setAccess(info.isHost ? "allowed" : "not-host"))
      .catch((caught) => setAccess(caught instanceof ApiError && caught.code === "game-not-found" ? "not-found" : "not-host"));
  }, [pin, user]);

  const { connected, send } = useGameSocket<HostMessage>(pin, "host", access === "allowed", {
    onMessage(message) {
      if (message.type === "view") setView(message.view);
      else if (message.type === "closed") setAccess("not-found");
    },
    onGameNotFound: () => setAccess("not-found"),
  });

  if (user === null) return <Navigate to="/login" replace />;

  if (access === "not-found" || access === "not-host") {
    return (
      <main className="centered">
        <h1 className="logo">Kohaat</h1>
        <p>{access === "not-found" ? texts.host.notFound : texts.host.notHost}</p>
        <p>
          <Link to="/quizzes">{texts.host.toQuizzes}</Link>
        </p>
      </main>
    );
  }

  if (!view) return <main className="centered">{texts.loading}</main>;

  return (
    <div className="host">
      {!connected && (
        <p className="reconnecting" role="status">
          {texts.play.reconnecting}
        </p>
      )}
      <HostPhase pin={pin} view={view} send={send} />
    </div>
  );
}

function HostPhase({ pin, view, send }: { pin: string; view: HostView; send: Send }) {
  const deadline = useMemo(
    () =>
      view.phase === "intro" || view.phase === "answering"
        ? deadlineFrom(view.remainingMs, view.phase === "intro" ? view.remainingMs : view.question.timeLimitSeconds * 1000)
        : undefined,
    [view],
  );

  switch (view.phase) {
    case "lobby":
      return <Lobby pin={pin} view={view} send={send} />;

    case "intro":
      return (
        <main className="host-main">
          <QuestionHeader question={view.question} />
          <h1 className="host-question">{view.question.text}</h1>
          <div className="host-fill" />
          {deadline && <CountdownBar deadline={deadline} />}
        </main>
      );

    case "answering":
      return (
        <main className="host-main">
          <QuestionHeader question={view.question} />
          <h1 className="host-question">{view.question.text}</h1>
          <div className="host-middle">
            <div className="host-side">{deadline && <CountdownNumber deadline={deadline} />}</div>
            <QuestionImage question={view.question} />
            <div className="host-side">
              <span className="countdown-number">{view.answeredCount}</span>
              <span>{texts.host.answered(view.playerCount)}</span>
            </div>
          </div>
          <div className="host-answers">
            {view.answers.map((answer, index) => (
              <div key={index} className={answerClass(index)}>
                <span className="letter">{ANSWER_LETTERS[index]}</span>
                <span>{answer}</span>
              </div>
            ))}
          </div>
        </main>
      );

    case "reveal": {
      const most = Math.max(...view.distribution, 1);
      return (
        <main className="host-main">
          <QuestionHeader question={view.question} />
          <h1 className="host-question">{view.question.text}</h1>
          <div className="host-middle">
            <div className="distribution">
              {view.distribution.map((count, index) => (
                <div key={index} className={`${answerClass(index)} bar-column`}>
                  <span className="bar-count">{count}</span>
                  <div className="bar" style={{ height: `${(count / most) * 100}%` }} />
                </div>
              ))}
            </div>
          </div>
          <div className="host-answers">
            {view.answers.map((answer, index) => (
              <div key={index} className={`${answerClass(index)}${index === view.correctIndex ? " correct" : " dimmed"}`}>
                <span className="letter">{ANSWER_LETTERS[index]}</span>
                <span>{answer}</span>
                {index === view.correctIndex && <span className="check">✓</span>}
              </div>
            ))}
          </div>
          <div className="host-actions">
            <button type="button" autoFocus onClick={() => send({ type: "next" })}>
              {view.isLastQuestion ? texts.host.showPodium : texts.host.showScoreboard}
            </button>
          </div>
        </main>
      );
    }

    case "scoreboard":
      return (
        <main className="host-main">
          <QuestionHeader question={view.question} />
          <h1 className="host-question">{texts.host.scoreboard}</h1>
          <StandingsList standings={view.standings} />
          <div className="host-actions">
            <button type="button" autoFocus onClick={() => send({ type: "next" })}>
              {texts.host.nextQuestion}
            </button>
          </div>
        </main>
      );

    case "podium":
      return (
        <main className="host-main">
          <p className="host-meta">{view.quizTitle}</p>
          <h1 className="host-question">{texts.host.podium}</h1>
          <ol className="podium">
            {view.standings.map((standing) => (
              <li key={standing.playerId} className={`place-${standing.rank}`}>
                <span className="place">{standing.rank}</span>
                <strong>{standing.nickname}</strong>
                <span>{texts.play.points(standing.score)}</span>
              </li>
            ))}
          </ol>
          <div className="host-actions">
            <Link to="/quizzes" className="button quiet">
              {texts.host.finish}
            </Link>
          </div>
        </main>
      );
  }
}

function Lobby({ pin, view, send }: { pin: string; view: Extract<HostView, { phase: "lobby" }>; send: Send }) {
  const [qr, setQr] = useState<string>();
  const joinUrl = `${location.origin}/play/${pin}`;

  useEffect(() => {
    QRCode.toDataURL(joinUrl, { margin: 1, width: 480 }).then(setQr, () => setQr(undefined));
  }, [joinUrl]);

  return (
    <main className="host-main">
      <p className="host-meta">
        {view.quizTitle} · {texts.quizzes.questionCount(view.questionCount)}
      </p>
      <div className="lobby-join">
        <div>
          <p>
            {texts.host.joinAt} <strong>{location.host}</strong>
          </p>
          <p>{texts.host.pin}</p>
          <p className="pin">
            {pin.slice(0, 3)} {pin.slice(3)}
          </p>
        </div>
        {qr && <img className="qr" src={qr} alt={texts.host.qrAlt} />}
      </div>

      <p className="host-meta" role="status">
        {view.players.length === 0 ? texts.host.waiting : texts.host.playerCount(view.players.length)}
      </p>
      <ul className="lobby-players">
        {view.players.map((player) => (
          <li key={player.id} className={player.connected ? "" : "offline"}>
            {player.nickname}
            <button
              type="button"
              className="quiet small"
              onClick={() => send({ type: "kick", playerId: player.id })}
              aria-label={texts.host.remove(player.nickname)}
              title={texts.host.remove(player.nickname)}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="host-fill" />
      <div className="host-actions">
        <button type="button" disabled={view.players.length === 0} onClick={() => send({ type: "start" })}>
          {texts.host.start}
        </button>
      </div>
    </main>
  );
}

function QuestionHeader({ question }: { question: QuestionView }) {
  return <p className="host-meta">{texts.game.questionOf(question.index + 1, question.count)}</p>;
}

function QuestionImage({ question }: { question: QuestionView }) {
  return question.imageId ? <img className="host-image" src={imageUrl(question.imageId)} alt="" /> : <div className="host-image" />;
}

function StandingsList({ standings }: { standings: Standing[] }) {
  return (
    <ol className="standings">
      {standings.map((standing) => (
        <li key={standing.playerId}>
          <span className="place">{standing.rank}</span>
          <strong>{standing.nickname}</strong>
          <span>{standing.score}</span>
        </li>
      ))}
    </ol>
  );
}
