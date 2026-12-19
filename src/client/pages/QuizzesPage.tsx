import { type ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { CreatedGame } from "../../shared/protocol";
import type { Quiz, QuizSummary } from "../../shared/quiz";
import { api, errorMessage } from "../api";
import { preferredTheme } from "../game/theme";
import { downloadJson } from "../image";
import { texts } from "../texts";

export function QuizzesPage() {
  const [quizzes, setQuizzes] = useState<QuizSummary[]>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [deleting, setDeleting] = useState<number>();
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const startGame = (quiz: QuizSummary) => {
    setError(undefined);
    api<CreatedGame>("POST", "/api/games", { quizId: quiz.id, theme: preferredTheme.get() })
      .then(({ pin }) => navigate(`/host/${pin}`))
      .catch((caught) => setError(errorMessage(caught)));
  };

  const load = useCallback(async () => {
    const result = await api<{ quizzes: QuizSummary[] }>("GET", "/api/quizzes");
    setQuizzes(result.quizzes);
  }, []);

  useEffect(() => {
    load().catch((caught) => setError(errorMessage(caught)));
  }, [load]);

  /** Runs a change, then reloads the list and shows the outcome. */
  const perform = async (change: () => Promise<string>) => {
    setError(undefined);
    setNotice(undefined);
    try {
      const done = await change();
      await load();
      setNotice(done);
    } catch (caught) {
      setError(errorMessage(caught));
    }
    setDeleting(undefined);
  };

  const importFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void perform(async () => {
      let content: unknown;
      try {
        content = JSON.parse(await file.text());
      } catch {
        content = {};
      }
      const { quiz } = await api<{ quiz: Quiz }>("POST", "/api/quizzes/import", content);
      return texts.quizzes.imported(quiz.title);
    });
  };

  const exportQuiz = (quiz: QuizSummary) => {
    setError(undefined);
    const fileName = `${quiz.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "quiz"}.kohaat.json`;
    downloadJson(`/api/quizzes/${quiz.id}/export`, fileName).catch((caught) => setError(errorMessage(caught)));
  };

  return (
    <>
      <div className="row">
        <h1>{texts.quizzes.title}</h1>
        <span className="spacer" />
        <button type="button" className="quiet" onClick={() => fileInput.current?.click()}>
          {texts.quizzes.import}
        </button>
        <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={importFile} />
        <Link to="/quizzes/new" className="button">
          {texts.quizzes.create}
        </Link>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      {quizzes === undefined ? (
        <p>{texts.loading}</p>
      ) : quizzes.length === 0 ? (
        <p>{texts.quizzes.empty}</p>
      ) : (
        <ul className="rows">
          {quizzes.map((quiz) => (
            <li key={quiz.id} className="card">
              <div className="row">
                <div className="grow">
                  <strong>{quiz.title}</strong>
                  <div className="muted">
                    {texts.quizzes.questionCount(quiz.questionCount)}
                    {quiz.ownerName && ` · ${texts.quizzes.by(quiz.ownerName)}`}
                  </div>
                  {quiz.description && <div>{quiz.description}</div>}
                </div>
                <button type="button" disabled={quiz.questionCount === 0} onClick={() => startGame(quiz)}>
                  {texts.quizzes.start}
                </button>
                <Link to={`/quizzes/${quiz.id}`} className="button quiet">
                  {quiz.canEdit ? texts.quizzes.edit : texts.quizzes.view}
                </Link>
                <button type="button" className="quiet" onClick={() => exportQuiz(quiz)}>
                  {texts.quizzes.export}
                </button>
                {quiz.canEdit && (
                  <button type="button" className="quiet danger" onClick={() => setDeleting(quiz.id)}>
                    {texts.quizzes.delete}
                  </button>
                )}
              </div>
              {deleting === quiz.id && (
                <div className="row">
                  <span className="grow">{texts.quizzes.confirmDelete(quiz.title)}</span>
                  <button
                    type="button"
                    className="danger"
                    onClick={() =>
                      void perform(async () => {
                        await api("DELETE", `/api/quizzes/${quiz.id}`);
                        return texts.quizzes.deleted(quiz.title);
                      })
                    }
                  >
                    {texts.quizzes.confirmYes}
                  </button>
                  <button type="button" className="quiet" onClick={() => setDeleting(undefined)}>
                    {texts.quizzes.cancel}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
