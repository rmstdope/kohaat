import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { CreatedGame } from "../../shared/protocol";
import type { Quiz } from "../../shared/quiz";
import { THEMES } from "../../shared/themes";
import { ApiError, api } from "../api";
import { useAuth } from "../auth";
import { ThemePicture } from "../game/theme";
import { type StartChoices, gameSettings, lastGameSettings } from "../gameSettings";
import { texts } from "../texts";
import { PaceSettings } from "./PaceSettings";
import { QuestionSettings } from "./QuestionSettings";
import { showFocused } from "./SettingRow";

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
  const [choices, setChoices] = useState(lastGameSettings.get);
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
        else setQuiz({ name: "unavailable", message: errorCode(caught) === "not-found" ? texts.quizzes.gone : texts.unknownError });
      });
    return () => {
      current = false;
    };
  }, [quizId, leave]);

  const open = () => {
    if (quiz.name !== "ready") return;
    setOpening(true);
    setError(undefined);
    api<CreatedGame>("POST", "/api/games", { quizId: Number(quizId), ...gameSettings(choices, quiz.questionCount) })
      .then(({ pin }) => {
        if (!present.current) return;
        lastGameSettings.set(choices);
        // Back from the lobby goes to the list, not here.
        navigate(`/host/${pin}`, { replace: true });
      })
      .catch((caught) => {
        if (!present.current) return;
        const code = errorCode(caught);
        if (code === "unauthorized") leave();
        else if (code === "not-found") setQuiz({ name: "unavailable", message: texts.quizzes.gone });
        else if (code === "quiz-empty") setQuiz((previous) => (previous.name === "ready" ? { ...previous, questionCount: 0 } : previous));
        else setError(texts.unknownError);
        setOpening(false);
      });
  };

  return <StartGameView quiz={quiz} choices={choices} opening={opening} error={error} onChange={setChoices} onOpen={open} />;
}

export interface StartGameViewProps {
  quiz: QuizState;
  choices: StartChoices;
  opening: boolean;
  error?: string;
  onChange(choices: StartChoices): void;
  onOpen(): void;
}

export function StartGameView({ quiz, choices, opening, error, onChange, onOpen }: StartGameViewProps) {
  const button = useRef<HTMLButtonElement>(null);
  const empty = quiz.name === "ready" && quiz.questionCount === 0;
  const message = empty ? texts.errors["quiz-empty"] : error;

  // Enter opens the game at once, also when trying again after a failure.
  useEffect(() => {
    // The button is always in sight, so the page stays where it is.
    if (quiz.name === "ready" && !opening) button.current?.focus({ preventScroll: true });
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

          <div className="card stack theme-box" role="radiogroup" aria-labelledby="start-theme" onFocus={showFocused}>
            <strong id="start-theme">{texts.start.theme}</strong>
            <div className="theme-choices">
              {THEMES.map((id) => (
                <label key={id} className="theme-choice">
                  <input type="radio" name="theme" value={id} checked={choices.theme === id} onChange={() => onChange({ ...choices, theme: id })} />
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

          <QuestionSettings choices={choices} quizLength={quiz.questionCount} onChange={onChange} />
          <PaceSettings choices={choices} onChange={onChange} />

          <div className="open-strip">
            {message && (
              <p className="error" role="alert">
                {message}
              </p>
            )}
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
