import { type FormEvent, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import type { GameErrorCode, PlayerMessage } from "../../shared/protocol";
import { DEFAULT_THEME, type ThemeId } from "../../shared/themes";
import type { PlayerView } from "../../shared/views";
import { CountdownBar, deadlineFrom } from "../game/Countdown";
import { ANSWER_LETTERS, answerClass } from "../game/answers";
import { GameRoot, Waiting, stagger } from "../game/theme";
import { texts } from "../texts";
import { useGameSocket } from "../useGameSocket";

type Status = "connecting" | "nickname" | "playing" | "removed" | "closed" | "not-found";

const MAX_NICKNAME_LENGTH = 15;
const tokenKey = (pin: string) => `kohaat:player:${pin}`;

/** localStorage can be unavailable (private mode); the game then works without reconnect. */
const storage = {
  get(pin: string) {
    try {
      return localStorage.getItem(tokenKey(pin)) ?? undefined;
    } catch {
      return undefined;
    }
  },
  set(pin: string, token: string | undefined) {
    try {
      if (token === undefined) localStorage.removeItem(tokenKey(pin));
      else localStorage.setItem(tokenKey(pin), token);
    } catch {
      // Nothing to do.
    }
  },
};

/** Changes when the screen should be rebuilt, so that a theme's entry animations replay. */
const sceneKey = (view: PlayerView) => `${view.phase}-${"question" in view ? view.question.index : ""}`;

export function PlayPage() {
  const pin = useParams().pin ?? "";
  const validPin = /^\d{6}$/.test(pin);
  const [status, setStatus] = useState<Status>("connecting");
  const [view, setView] = useState<PlayerView>();
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);
  const [nickname, setNickname] = useState("");
  const [joinError, setJoinError] = useState<GameErrorCode>();

  const { connected, send, stop } = useGameSocket<PlayerMessage>(pin, "player", validPin, {
    onOpen(send) {
      const token = storage.get(pin);
      if (token) send({ type: "rejoin", token });
      else setStatus("nickname");
    },
    onMessage(message) {
      switch (message.type) {
        case "joined":
          storage.set(pin, message.token);
          setStatus("playing");
          setJoinError(undefined);
          break;
        case "view":
          setView(message.view);
          break;
        case "theme":
          setTheme(message.theme);
          break;
        case "error":
          if (message.error === "unknown-token") {
            // A token from an earlier game that had the same PIN.
            storage.set(pin, undefined);
            setStatus("nickname");
          } else if (message.error === "nickname-taken" || message.error === "nickname-invalid" || message.error === "game-over") {
            setJoinError(message.error);
          }
          break;
        case "removed":
          storage.set(pin, undefined);
          setStatus("removed");
          stop();
          break;
        case "closed":
          storage.set(pin, undefined);
          setStatus("closed");
          stop();
          break;
      }
    },
    onGameNotFound() {
      storage.set(pin, undefined);
      setStatus("not-found");
    },
  });

  const join = (event: FormEvent) => {
    event.preventDefault();
    setJoinError(undefined);
    send({ type: "join", nickname });
  };

  if (status === "not-found" || status === "removed" || status === "closed" || !validPin) {
    const message = status === "removed" ? texts.play.removed : status === "closed" ? texts.play.closed : texts.play.notFound;
    return (
      <GameRoot theme={theme} kind="play">
        <main className="centered">
          <h1 className="logo">Kohaat</h1>
          <p>{message}</p>
          <p>
            <Link to="/">{texts.play.toStart}</Link>
          </p>
        </main>
      </GameRoot>
    );
  }

  if (status === "nickname") {
    return (
      <GameRoot theme={theme} kind="play">
        <main className="centered">
          <h1 className="logo">Kohaat</h1>
          <form className="card stack" onSubmit={join}>
            <label>
              {texts.play.nickname}
              <input
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                maxLength={MAX_NICKNAME_LENGTH}
                autoComplete="off"
                autoFocus
                required
              />
            </label>
            {joinError && (
              <p className="error" role="alert">
                {texts.play.joinErrors[joinError as keyof typeof texts.play.joinErrors]}
              </p>
            )}
            <button type="submit" disabled={!connected || nickname.trim().length === 0}>
              {texts.play.join}
            </button>
          </form>
        </main>
      </GameRoot>
    );
  }

  if (!view) {
    return (
      <GameRoot theme={theme} kind="play">
        <main className="centered">
          <p>{texts.play.connecting}</p>
          <Waiting />
        </main>
      </GameRoot>
    );
  }

  return (
    <GameRoot theme={theme} kind="play">
      <header className="play-header">
        <strong>{view.nickname}</strong>
        <span key={view.score} className="score tick">
          {texts.play.points(view.score)}
        </span>
      </header>
      {!connected && (
        <p className="reconnecting" role="status">
          {texts.play.reconnecting}
        </p>
      )}
      <PlayerPhase key={sceneKey(view)} view={view} onAnswer={(index) => send({ type: "answer", index })} />
    </GameRoot>
  );
}

const placeText = (rank: number, shared: boolean | undefined, count: number) =>
  shared ? texts.play.sharedRank(rank, count) : texts.play.rank(rank, count);

export function PlayerPhase({ view, onAnswer }: { view: PlayerView; onAnswer(index: number): void }) {
  // The deadline is fixed when a view arrives, not on every render.
  const deadline = useMemo(
    () =>
      view.phase === "intro" || view.phase === "answering"
        ? deadlineFrom(view.remainingMs, view.phase === "intro" ? view.remainingMs : view.question.timeLimitSeconds * 1000)
        : undefined,
    [view],
  );
  // Shown at once when a button is pressed, before the server confirms.
  const [pressed, setPressed] = useState<number>();

  switch (view.phase) {
    case "lobby":
      return (
        <main className="play-main scene-lobby">
          <h1>{texts.play.youAreIn}</h1>
          <p>{texts.play.seeYourName}</p>
          <Waiting />
          <p className="muted">{view.quizTitle}</p>
        </main>
      );

    case "intro":
      return (
        <main className="play-main scene-intro">
          <p className="muted">{texts.game.questionOf(view.question.index + 1, view.question.count)}</p>
          <h1>{view.question.text}</h1>
          <p>{texts.play.getReady}</p>
          {deadline && <CountdownBar deadline={deadline} />}
        </main>
      );

    case "answering": {
      const chosen = view.chosenIndex ?? pressed;
      return (
        <main className="play-main scene-answering">
          <p className="play-question">{view.question.text}</p>
          {deadline && <CountdownBar deadline={deadline} />}
          {chosen !== undefined && <p role="status">{texts.play.answerSent}</p>}
          <div className="play-answers">
            {view.answers.map((answer, index) => (
              <button
                key={index}
                type="button"
                className={`${answerClass(index)}${chosen === undefined ? "" : chosen === index ? " chosen" : " dimmed"}`}
                style={stagger(index)}
                disabled={chosen !== undefined}
                onClick={() => {
                  setPressed(index);
                  onAnswer(index);
                }}
              >
                <span className="letter">{ANSWER_LETTERS[index]}</span>
                <span>{answer}</span>
              </button>
            ))}
          </div>
        </main>
      );
    }

    case "reveal":
      return (
        <main className={`play-main scene-reveal result ${view.correct ? "correct" : "wrong"}`}>
          <div className="burst" aria-hidden="true" />
          <h1>{view.correct ? texts.play.correct : view.chosenIndex === undefined ? texts.play.noAnswer : texts.play.wrong}</h1>
          <p className="big">{texts.play.pointsEarned(view.pointsEarned)}</p>
          {!view.correct && (
            <p>
              {texts.play.correctWas} <strong>{view.answers[view.correctIndex]}</strong>
            </p>
          )}
          {view.rank !== undefined && <p>{placeText(view.rank, view.shared, view.playerCount)}</p>}
        </main>
      );

    case "scoreboard":
      return (
        <main className="play-main scene-scoreboard">
          <h1>{placeText(view.rank, view.shared, view.playerCount)}</h1>
          <p>{texts.play.lookAtScreen}</p>
          <Waiting />
        </main>
      );

    case "podium":
      return (
        <main className={`play-main scene-podium${view.rank <= 3 ? " medal" : ""}`}>
          <div className="burst" aria-hidden="true" />
          <p className="muted">{texts.play.finished}</p>
          <h1>{placeText(view.rank, view.shared, view.playerCount)}</h1>
          <p className="big">{texts.play.points(view.score)}</p>
          <p>
            <Link to="/">{texts.play.toStart}</Link>
          </p>
        </main>
      );
  }
}
