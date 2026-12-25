import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { Quiz, QuizSummary } from "../../shared/quiz";
import { ApiError, api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { downloadJson } from "../image";
import { type Row, asksFirst, placeRows, sharingLine } from "../quizList";
import { texts } from "../texts";
import { type Line, QuizzesView } from "./QuizzesView";

/** Where in a row the keyboard focus is to go once the row has been drawn again. */
const FOCUS = {
  question: ".sharing-question button",
  choice: ".sharing-choice input:checked",
  firstAction: ".row-actions :is(a, button:not(:disabled))",
};

export function QuizzesPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[]>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [line, setLine] = useState<Line>();
  const [asking, setAsking] = useState<number>();
  const [deleting, setDeleting] = useState<number>();
  const [focus, setFocus] = useState<{ quizId: number; selector: string }>();
  /** Only the latest choice says who sees its quiz; a failure is always said. */
  const latestChoice = useRef(0);
  const navigate = useNavigate();
  const [welcome, setWelcome] = useState<string>();
  const [params, setParams] = useSearchParams();

  // A new account lands on ?welcome, signing up to one there was on ?had-account, and
  // choosing a new password on ?new-password.
  // The line stays until the page is left; the address does not keep it.
  useEffect(() => {
    const arrival = ["welcome", "had-account", "new-password"].find((name) => params.has(name));
    if (!arrival || !user) return;
    if (arrival === "new-password") setWelcome(texts.quizzes.newPassword);
    else setWelcome((arrival === "had-account" ? texts.quizzes.hadAccount : texts.quizzes.welcome)(user.name));
    setParams({}, { replace: true });
  }, [params, setParams, user]);

  const load = useCallback(async () => {
    const result = await api<{ quizzes: QuizSummary[] }>("GET", "/api/quizzes");
    setRows((previous) => placeRows(previous, result.quizzes));
  }, []);

  useEffect(() => {
    load().catch((caught) => setError(errorMessage(caught)));
  }, [load]);

  useEffect(() => {
    if (focus) document.querySelector<HTMLElement>(`[data-quiz="${focus.quizId}"] ${focus.selector}`)?.focus();
  }, [focus]);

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

  const importFile = (file: File) => {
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

  const exportQuiz = (quiz: Row) => {
    setError(undefined);
    const fileName = `${quiz.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "quiz"}.kohaat.json`;
    downloadJson(`/api/quizzes/${quiz.id}/export`, fileName).catch((caught) => {
      if (caught instanceof ApiError && caught.code === "not-found") setLine({ quizId: quiz.id, kind: "failed", text: texts.quizzes.gone });
      else setError(errorMessage(caught));
    });
  };

  const update = (id: number, change: Partial<Row>) => setRows((previous) => previous?.map((row) => (row.id === id ? { ...row, ...change } : row)));

  const share = async (row: Row, shared: boolean) => {
    const choice = latestChoice.current;
    update(row.id, { shared, pending: true });
    try {
      await api("PUT", `/api/quizzes/${row.id}/shared`, { shared });
      update(row.id, { pending: false });
      if (choice === latestChoice.current) setLine({ quizId: row.id, kind: "sharing", text: sharingLine(row, shared, user?.isAdmin ?? false) });
    } catch {
      update(row.id, { shared: row.shared, pending: false });
      setLine({ quizId: row.id, kind: "failed", text: texts.quizzes.changeFailed });
    }
  };

  const newChoice = () => {
    latestChoice.current++;
    // The message above the list may say what this choice makes untrue ("Det är privat.").
    setNotice(undefined);
    setLine(undefined);
    setAsking(undefined);
  };

  return (
    <QuizzesView
      welcome={welcome}
      rows={rows}
      error={error}
      notice={notice}
      line={line}
      asking={asking}
      deleting={deleting}
      onImport={importFile}
      onStart={(row) => void navigate(`/quizzes/${row.id}/start`)}
      onExport={exportQuiz}
      onChoose={(row, shared) => {
        newChoice();
        if (asksFirst(row, shared)) {
          setAsking(row.id);
          setFocus({ quizId: row.id, selector: FOCUS.question });
        } else {
          void share(row, shared);
        }
      }}
      onStopSharing={(row) => {
        newChoice();
        setFocus({ quizId: row.id, selector: FOCUS.firstAction });
        void share(row, false);
      }}
      onKeepSharing={(row) => {
        setAsking(undefined);
        setFocus({ quizId: row.id, selector: FOCUS.choice });
      }}
      onAskDelete={(row) => setDeleting(row.id)}
      onDelete={(row) =>
        void perform(async () => {
          await api("DELETE", `/api/quizzes/${row.id}`);
          return texts.quizzes.deleted(row.title);
        })
      }
      onCancelDelete={() => setDeleting(undefined)}
    />
  );
}
