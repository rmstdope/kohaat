import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { CreatedGame, GameSettings } from "../../shared/protocol";
import type { Quiz } from "../../shared/quiz";
import { THEMES } from "../../shared/themes";
import { ApiError, api } from "../api";
import { useAuth } from "../auth";
import { ThemePicture } from "../game/theme";
import { lastGameSettings } from "../gameSettings";
import { texts } from "../texts";

type QuizState =
  | { name: "loading" }
  | { name: "ready"; title: string; questionCount: number }
  /** No settings to show: the quiz is gone or could not be loaded. */
  | { name: "unavailable"; message: string };

const errorCode = (caught: unknown) => (caught instanceof ApiError ? caught.code : undefined);

/** Asks how the game is to be played before it is opened. */
export function StartGamePage() {
  const quizId = useParams().quizId ?? "";
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [quiz, setQuiz] = useState<QuizState>({ name: "loading" });
  const [settings, setSettings] = useState(lastGameSettings.get);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string>();
  /** Someone who has left the page must not be pulled into the lobby. */
  const present = useRef(true);

  useEffect(() => {
    present.current = true;
    return () => {
      present.current = false;
    };
  }, []);

  // An expired session: logging out leads to the login page.
  const leave = useCallback(() => {
    logout().catch(() => setQuiz({ name: "unavailable", message: texts.unknownError }));
  }, [logout]);

  useEffect(() => {
    let current = true;
    api<{ quiz: Quiz }>("GET", `/api/quizzes/${quizId}`)
      .then(({ quiz }) => {
        if (current) setQuiz({ name: "ready", title: quiz.title, questionCount: quiz.questions.length });
      })
      .catch((caught) => {
        if (!current) return;
        if (errorCode(caught) === "unauthorized") leave();
        else setQuiz({ name: "unavailable", message: errorCode(caught) === "not-found" ? texts.start.gone : texts.unknownError });
      });
    return () => {
      current = false;
    };
  }, [quizId, leave]);

  const open = () => {
    setOpening(true);
    setError(undefined);
    api<CreatedGame>("POST", "/api/games", { quizId: Number(quizId), ...settings })
      .then(({ pin }) => {
        if (!present.current) return;
        lastGameSettings.set(settings);
        // Back from the lobby goes to the list, not here.
        navigate(`/host/${pin}`, { replace: true });
      })
      .catch((caught) => {
        if (!present.current) return;
        const code = errorCode(caught);
        if (code === "unauthorized") leave();
        else if (code === "not-found") setQuiz({ name: "unavailable", message: texts.start.gone });
        else if (code === "quiz-empty") setQuiz((previous) => (previous.name === "ready" ? { ...previous, questionCount: 0 } : previous));
        else setError(texts.unknownError);
        setOpening(false);
      });
  };

  return <StartGameView quiz={quiz} settings={settings} opening={opening} error={error} onChange={setSettings} onOpen={open} />;
}

export interface StartGameViewProps {
  quiz: QuizState;
  settings: GameSettings;
  opening: boolean;
  error?: string;
  onChange(settings: GameSettings): void;
  onOpen(): void;
}

export function StartGameView({ quiz, settings, opening, error, onChange, onOpen }: StartGameViewProps) {
  const button = useRef<HTMLButtonElement>(null);
  const empty = quiz.name === "ready" && quiz.questionCount === 0;
  const message = empty ? texts.errors["quiz-empty"] : error;

  // Enter opens the game at once, also when trying again after a failure.
  useEffect(() => {
    if (quiz.name === "ready" && !opening) button.current?.focus();
  }, [quiz.name, opening]);

  return (
    <>
      <p>
        <Link to="/quizzes">← {texts.editor.back}</Link>
      </p>
      {quiz.name === "loading" && <p>{texts.loading}</p>}
      {quiz.name === "unavailable" && (
        <p className="error" role="alert">
          {quiz.message}
        </p>
      )}
      {quiz.name === "ready" && (
        <>
          <div>
            <h1>{texts.start.title}</h1>
            <div className="muted long-title">
              {quiz.title} · {texts.quizzes.questionCount(quiz.questionCount)}
            </div>
          </div>

          <div className="card stack" role="radiogroup" aria-labelledby="start-theme">
            <strong id="start-theme">{texts.start.theme}</strong>
            <div className="theme-choices">
              {THEMES.map((id) => (
                <label key={id} className="theme-choice">
                  <input type="radio" name="theme" value={id} checked={settings.theme === id} onChange={() => onChange({ ...settings, theme: id })} />
                  <ThemePicture theme={id} />
                  <span className="theme-name">
                    {texts.themes[id]}
                    <span className="tick" aria-hidden="true">
                      ✓
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="card row" role="radiogroup" aria-labelledby="start-shuffle" aria-describedby="start-shuffle-hint">
            <div className="setting-text">
              <strong id="start-shuffle">{texts.start.shuffle}</strong>
              <span id="start-shuffle-hint">{texts.start.shuffleHint}</span>
            </div>
            <div className="row">
              {[true, false].map((on) => (
                <label key={String(on)} className="segment">
                  <input
                    type="radio"
                    name="shuffle"
                    value={on ? "on" : "off"}
                    checked={settings.shuffleAnswers === on}
                    onChange={() => onChange({ ...settings, shuffleAnswers: on })}
                  />
                  {on ? texts.start.on : texts.start.off}
                </label>
              ))}
            </div>
          </div>

          {message && (
            <p className="error" role="alert">
              {message}
            </p>
          )}
          <div>
            <button
              ref={button}
              type="button"
              className="open-game"
              disabled={opening || empty}
              onClick={onOpen}
              // A key still held from the press that led here must not open the game.
              onKeyDown={(event) => {
                if (event.repeat) event.preventDefault();
              }}
            >
              {opening ? texts.start.opening : texts.start.open}
            </button>
          </div>
        </>
      )}
    </>
  );
}
