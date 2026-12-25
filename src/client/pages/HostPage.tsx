import QRCode from "qrcode";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import type { GameInfo, HostMessage, ScreenRef } from "../../shared/protocol";
import { DEFAULT_THEME, type ThemeId } from "../../shared/themes";
import type { HostView, QuestionView, Standing } from "../../shared/views";
import { ApiError, api } from "../api";
import { useAuth } from "../auth";
import { CountdownBar, CountdownNumber, deadlineFrom } from "../game/Countdown";
import { ANSWER_LETTERS, answerClass } from "../game/answers";
import { GameRoot, stagger } from "../game/theme";
import { imageUrl } from "../image";
import { texts } from "../texts";
import { type Send, useGameSocket } from "../useGameSocket";

type Access = "checking" | "allowed" | "not-host" | "not-found";

/** Changes when the screen should be rebuilt, so that a theme's entry animations replay. */
const sceneKey = (view: HostView) => `${view.phase}-${"question" in view ? view.question.index : ""}`;

export function HostPage() {
  const pin = useParams().pin ?? "";
  const { user, refresh } = useAuth();
  const [access, setAccess] = useState<Access>("checking");
  const [view, setView] = useState<HostView>();
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);

  /** Counts the times the server has turned this screen away, to ask again who may show it. */
  const [turnedAway, setTurnedAway] = useState(0);

  useEffect(() => {
    if (!user) return;
    api<GameInfo>("GET", `/api/games/${pin}`)
      .then((info) => setAccess(info.isHost ? "allowed" : "not-host"))
      .catch((caught) => setAccess(caught instanceof ApiError && caught.code === "game-not-found" ? "not-found" : "not-host"));
  }, [pin, user, turnedAway]);

  const { connected, send } = useGameSocket<HostMessage>(pin, "host", access === "allowed", {
    onMessage(message) {
      if (message.type === "view") setView(message.view);
      else if (message.type === "theme") setTheme(message.theme);
      else if (message.type === "closed") setAccess("not-found");
    },
    onGameNotFound: () => setAccess("not-found"),
    // Finding nobody logged in leads to the login page. Logged in again meanwhile, as after
    // a new password, the host connects anew.
    onLoggedOut: () => {
      setAccess("checking");
      void refresh().then(() => setTurnedAway((times) => times + 1));
    },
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
    <GameRoot theme={theme} kind="host">
      {!connected && (
        <p className="reconnecting" role="status">
          {texts.play.reconnecting}
        </p>
      )}
      <HostPhase key={sceneKey(view)} pin={pin} view={view} send={send} connected={connected} />
    </GameRoot>
  );
}

interface HostPhaseProps {
  pin: string;
  view: HostView;
  send: Send;
  connected: boolean;
}

export function HostPhase({ pin, view, send, connected }: HostPhaseProps) {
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
        <main className="host-main scene-intro">
          <QuestionHeader question={view.question} />
          <div className="host-fill" />
          <h1 className="host-question">{view.question.text}</h1>
          <div className="host-fill" />
          {deadline && <CountdownBar deadline={deadline} />}
        </main>
      );

    case "answering":
      return (
        <main className="host-main scene-answering">
          <QuestionHeader question={view.question} />
          <h1 className="host-question">{view.question.text}</h1>
          <div className="host-middle">
            <div className="host-side timer">{deadline && <CountdownNumber deadline={deadline} />}</div>
            <QuestionImage question={view.question} />
            <div className="host-side">
              <span key={view.answeredCount} className="countdown-number tick">
                {view.answeredCount}
              </span>
              <span>{texts.host.answered(view.playerCount)}</span>
            </div>
          </div>
          {deadline && <CountdownBar deadline={deadline} />}
          <div className="host-answers">
            {view.answers.map((answer, index) => (
              <div key={index} className={answerClass(index)} style={stagger(index)}>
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
        <main className="host-main scene-reveal">
          <QuestionHeader question={view.question} />
          <h1 className="host-question">{view.question.text}</h1>
          <div className="host-middle">
            <div className="distribution">
              {view.distribution.map((count, index) => (
                <div
                  key={index}
                  className={`answer-${index} bar-column${index === view.correctIndex ? " correct" : ""}`}
                  style={stagger(index)}
                >
                  <span className="bar-count">{count}</span>
                  <div className="bar" style={{ height: `${(count / most) * 100}%` }} />
                </div>
              ))}
            </div>
          </div>
          <div className="host-answers">
            {view.answers.map((answer, index) => (
              <div
                key={index}
                className={`${answerClass(index)}${index === view.correctIndex ? " correct" : " dimmed"}`}
                style={stagger(index)}
              >
                <span className="letter">{ANSWER_LETTERS[index]}</span>
                <span>{answer}</span>
                {index === view.correctIndex && <span className="check">✓</span>}
              </div>
            ))}
          </div>
          <GoOn phase="reveal" index={view.question.index} label={ON_FROM_REVEAL[view.next]} waitSeconds={view.waitSeconds} connected={connected} send={send} />
        </main>
      );
    }

    case "scoreboard":
      return (
        <main className="host-main scene-scoreboard">
          <QuestionHeader question={view.question} />
          <h1 className="host-question">{texts.host.scoreboard}</h1>
          <StandingsList standings={view.standings} />
          <GoOn phase="scoreboard" index={view.question.index} label={texts.host.nextQuestion} waitSeconds={view.waitSeconds} connected={connected} send={send} />
        </main>
      );

    case "podium":
      return (
        <main className="host-main scene-podium">
          <p className="host-meta">{view.quizTitle}</p>
          <h1 className="host-question">{texts.host.podium}</h1>
          <ol className={isCrowded(view.standings) ? "podium crowded" : "podium"}>
            {view.standings.map((standing, index) => (
              // The winner is revealed last.
              <li key={standing.players[0]!.playerId} className={`place-${standing.rank}`} style={stagger(view.standings.length - 1 - index)}>
                <span className="place">{standing.rank}</span>
                <strong>
                  <Names players={standing.players} />
                </strong>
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

type LobbyProps = Pick<HostPhaseProps, "pin" | "send"> & { view: Extract<HostView, { phase: "lobby" }> };

function Lobby({ pin, view, send }: LobbyProps) {
  const [qr, setQr] = useState<string>();
  const joinUrl = `${location.origin}/play/${pin}`;

  useEffect(() => {
    QRCode.toDataURL(joinUrl, { margin: 1, width: 480 }).then(setQr, () => setQr(undefined));
  }, [joinUrl]);

  return (
    <main className="host-main scene-lobby">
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
            {[...pin].map((digit, index) => (
              <span key={index} style={stagger(index)}>
                {digit}
              </span>
            ))}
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
        <button type="button" className="start" disabled={view.players.length === 0} onClick={() => send({ type: "start" })}>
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

/**
 * Everyone on one line of the standings. Each name is one unbreakable piece with
 * its comma, so lines break only between names and none starts with a comma.
 */
function Names({ players }: { players: Standing["players"] }) {
  return players.map(({ playerId, nickname }, index) => (
    <Fragment key={playerId}>
      {index > 0 && " "}
      <span className="unbroken">{index === players.length - 1 ? nickname : `${nickname},`}</span>
    </Fragment>
  ));
}

/** Past this many letters of names, the winners no longer fit the screen in large letters. */
const CROWDED_LETTERS = 90;

const isCrowded = (standings: Standing[]) =>
  standings.flatMap((standing) => standing.players).reduce((letters, { nickname }) => letters + nickname.length, 0) > CROWDED_LETTERS;

const ON_FROM_REVEAL = {
  scoreboard: texts.host.showScoreboard,
  question: texts.host.nextQuestion,
  podium: texts.host.showPodium,
};

interface GoOnProps extends ScreenRef {
  label: string;
  /** How long this screen waits before going on by itself; absent when it does not. */
  waitSeconds?: number;
  connected: boolean;
  send: Send;
}

/**
 * The way on from an answer or the scoreboard. The wait is counted down here and
 * not on the server, so a shared screen that is lost or reloaded cannot be left
 * behind: it starts the wait again from the beginning when it is back.
 */
function GoOn({ phase, index, label, waitSeconds, connected, send }: GoOnProps) {
  const button = useRef<HTMLButtonElement>(null);
  // Not tied to the view, which is sent again when players come and go.
  const wait = useMemo(
    () => (waitSeconds !== undefined && connected ? deadlineFrom(waitSeconds * 1000, waitSeconds * 1000) : undefined),
    [waitSeconds, connected],
  );

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => send({ type: "next", from: { phase, index } }), wait.totalMs);
    return () => clearTimeout(timer);
  }, [wait, phase, index, send]);

  return (
    <>
      {wait && <CountdownBar deadline={wait} />}
      <div className="host-actions">
        {waitSeconds !== undefined && (
          <button
            type="button"
            className="quiet"
            onClick={() => {
              send({ type: "pause", from: { phase, index } });
              button.current?.focus();
            }}
          >
            {texts.host.pause}
          </button>
        )}
        <button
          ref={button}
          type="button"
          autoFocus
          onClick={() => send({ type: "next", from: { phase, index } })}
          // A key still held from the press on Pausa must not go on.
          onKeyDown={(event) => {
            if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
          }}
        >
          {label}
        </button>
      </div>
    </>
  );
}

function StandingsList({ standings }: { standings: Standing[] }) {
  return (
    <ol className="standings">
      {standings.map((standing, index) => (
        <li key={standing.players[0]!.playerId} style={stagger(index)}>
          <span className="place">{standing.rank}</span>
          <strong>
            <Names players={standing.players} />
          </strong>
          <span>{standing.score}</span>
        </li>
      ))}
    </ol>
  );
}
