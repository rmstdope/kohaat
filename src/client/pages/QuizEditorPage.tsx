import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  MAX_ANSWERS,
  MAX_ANSWER_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_QUESTIONS,
  MAX_QUESTION_LENGTH,
  MAX_TITLE_LENGTH,
  MIN_ANSWERS,
  type Question,
  type Quiz,
  type QuizInput,
  TIME_LIMITS_SECONDS,
  newQuestion,
  validateQuiz,
} from "../../shared/quiz";
import { ApiError, api, errorMessage } from "../api";
import { describeProblem } from "../describeProblem";
import { imageUrl, uploadImage } from "../image";
import { texts } from "../texts";
import { QuizGone } from "./QuizGone";

/** A question being edited; the key keeps React's list items stable while reordering. */
type DraftQuestion = Question & { key: number };
interface Draft {
  title: string;
  description: string;
  questions: DraftQuestion[];
}

let nextKey = 1;
const withKey = (question: Question): DraftQuestion => ({ ...question, key: nextKey++ });
const toInput = (draft: Draft): QuizInput => ({
  title: draft.title,
  description: draft.description,
  questions: draft.questions.map(({ key: _key, ...question }) => question),
});
const serialize = (draft: Draft) => JSON.stringify(toInput(draft));

export function QuizEditorPage() {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>();
  const [savedState, setSavedState] = useState("");
  const [readOnly, setReadOnly] = useState(false);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [gone, setGone] = useState(false);
  /** The content the screen was read or saved from. */
  const [version, setVersion] = useState<string>();
  /** A save found the quiz changed, or deleted, elsewhere. */
  const [ask, setAsk] = useState<"changed" | "gone">();
  const askButton = useRef<HTMLButtonElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  /** The question has been taken away: the focus goes back to "Spara" once it is there. */
  const backToSave = useRef(false);

  const load = (quiz: Quiz) => {
    const loaded: Draft = { title: quiz.title, description: quiz.description, questions: quiz.questions.map(withKey) };
    setDraft(loaded);
    setSavedState(serialize(loaded));
    setVersion(quiz.version);
    setReadOnly(!quiz.canEdit);
  };

  useEffect(() => {
    if (quizId === undefined) {
      const empty: Draft = { title: "", description: "", questions: [withKey(newQuestion())] };
      setDraft(empty);
      setSavedState(serialize(empty));
      return;
    }
    api<{ quiz: Quiz }>("GET", `/api/quizzes/${quizId}`)
      .then(({ quiz }) => load(quiz))
      .catch((caught) => {
        if (caught instanceof ApiError && caught.code === "not-found") setGone(true);
        else setError(errorMessage(caught));
      });
  }, [quizId]);

  const dirty = draft !== undefined && serialize(draft) !== savedState;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (saving) return;
    if (ask) askButton.current?.focus();
    else if (backToSave.current) {
      backToSave.current = false;
      saveButton.current?.focus();
    }
  }, [ask, saving]);

  useEffect(() => {
    if (!ask || saving) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      backToSave.current = true;
      setAsk(undefined);
      setError(undefined);
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [ask, saving]);

  if (gone) return <QuizGone />;

  if (!draft) {
    return error ? (
      <p className="error" role="alert">
        {error}
      </p>
    ) : (
      <p>{texts.loading}</p>
    );
  }

  const update = (change: Partial<Draft>) => {
    setDraft({ ...draft, ...change });
    // A problem message describes the previous state; it is rechecked on the next save.
    setError(undefined);
  };
  const setQuestions = (questions: DraftQuestion[]) => update({ questions });
  const updateQuestion = (index: number, change: Partial<Question>) =>
    setQuestions(draft.questions.map((question, i) => (i === index ? { ...question, ...change } : question)));

  const move = (index: number, offset: number) => {
    const questions = [...draft.questions];
    const [moved] = questions.splice(index, 1);
    questions.splice(index + offset, 0, moved!);
    setQuestions(questions);
  };

  /** What is on the screen, if it may be saved; otherwise what is wrong is said. */
  const valid = (): QuizInput | undefined => {
    setError(undefined);
    const checked = validateQuiz(toInput(draft));
    if (checked.ok) return checked.quiz;
    setError(describeProblem(checked.problem));
    return undefined;
  };

  /** Takes the question away after something else went wrong. */
  const fail = (caught: unknown) => {
    backToSave.current = true;
    setAsk(undefined);
    setError(errorMessage(caught));
  };

  /** What a save or a fetch of a stored quiz failed with. */
  const failStored = (caught: unknown) => {
    const code = caught instanceof ApiError ? caught.code : undefined;
    if (code === "quiz-changed") setAsk("changed");
    else if (code === "not-found") setAsk("gone");
    else fail(caught);
  };

  const create = async (input: QuizInput) => {
    const { quiz } = await api<{ quiz: Quiz }>("POST", "/api/quizzes", input);
    setSavedState(serialize(draft));
    setVersion(quiz.version);
    setAsk(undefined);
    void navigate(`/quizzes/${quiz.id}`, { replace: true });
  };

  /** `over` saves also when the quiz has been changed elsewhere. */
  const save = async (over = false) => {
    const input = valid();
    if (!input) {
      if (ask) backToSave.current = true;
      setAsk(undefined);
      return;
    }
    setSaving(true);
    try {
      if (quizId === undefined) {
        await create(input);
      } else {
        const { quiz } = await api<{ quiz: Quiz }>("PUT", `/api/quizzes/${quizId}`, over ? input : { ...input, version });
        setSavedState(serialize(draft));
        setVersion(quiz.version);
        setAsk(undefined);
      }
    } catch (caught) {
      failStored(caught);
    }
    setSaving(false);
  };

  /** "Hämta det nya": the stored quiz takes the place of what is on the screen. */
  const takeNew = async () => {
    setError(undefined);
    setSaving(true);
    try {
      load((await api<{ quiz: Quiz }>("GET", `/api/quizzes/${quizId}`)).quiz);
      setAsk(undefined);
    } catch (caught) {
      failStored(caught);
    }
    setSaving(false);
  };

  /** The quiz is gone: what is on the screen becomes a new one. It stays asked until that works. */
  const saveAsNew = async () => {
    const input = valid();
    if (!input) return;
    setSaving(true);
    try {
      await create(input);
    } catch (caught) {
      setError(errorMessage(caught));
    }
    setSaving(false);
  };

  return (
    <fieldset className="plain stack" disabled={readOnly}>
      <p>
        <Link
          to="/quizzes"
          onClick={(event) => {
            if (dirty && !window.confirm(texts.editor.confirmLeave)) event.preventDefault();
          }}
        >
          ← {texts.editor.back}
        </Link>
      </p>
      {readOnly && <p className="notice">{texts.editor.readOnly}</p>}

      <div className="card stack">
        <label>
          {texts.editor.quizTitle}
          <input
            value={draft.title}
            onChange={(event) => update({ title: event.target.value })}
            maxLength={MAX_TITLE_LENGTH}
            placeholder={texts.editor.newTitle}
          />
        </label>
        <label>
          {texts.editor.description}
          <input
            value={draft.description}
            onChange={(event) => update({ description: event.target.value })}
            maxLength={MAX_DESCRIPTION_LENGTH}
          />
        </label>
      </div>

      {draft.questions.map((question, index) => (
        <QuestionCard
          key={question.key}
          number={index + 1}
          question={question}
          readOnly={readOnly}
          canMoveUp={index > 0}
          canMoveDown={index < draft.questions.length - 1}
          canDuplicate={draft.questions.length < MAX_QUESTIONS}
          onChange={(change) => updateQuestion(index, change)}
          onMove={(offset) => move(index, offset)}
          onDuplicate={() => {
            const { key: _key, ...copy } = question;
            const questions = [...draft.questions];
            questions.splice(index + 1, 0, withKey(structuredClone(copy)));
            setQuestions(questions);
          }}
          onDelete={() => setQuestions(draft.questions.filter((_, i) => i !== index))}
        />
      ))}

      {!readOnly && (
        <>
          <button
            type="button"
            className="quiet"
            disabled={draft.questions.length >= MAX_QUESTIONS}
            onClick={() => setQuestions([...draft.questions, withKey(newQuestion())])}
          >
            + {texts.editor.addQuestion}
          </button>

          <div className={ask ? "savebar asking" : "savebar"}>
            {error ? (
              <span className="error grow" role="alert">
                {error}
              </span>
            ) : ask ? (
              <span key={ask} className={ask === "gone" ? "error grow" : "grow"} role="alert">
                {ask === "gone" ? texts.editor.goneElsewhere : texts.editor.changedElsewhere}
              </span>
            ) : (
              <span className="muted grow" role="status">
                {dirty ? texts.editor.unsaved : texts.editor.saved}
              </span>
            )}
            {ask === "changed" ? (
              <>
                <button key="take" ref={askButton} type="button" className="quiet" disabled={saving} onClick={() => void takeNew()}>
                  {texts.editor.takeNew}
                </button>
                <button key="over" type="button" className="quiet danger" disabled={saving} onClick={() => void save(true)}>
                  {texts.editor.saveAnyway}
                </button>
              </>
            ) : ask === "gone" ? (
              <button key="new" ref={askButton} type="button" disabled={saving} onClick={() => void saveAsNew()}>
                {texts.editor.saveAsNew}
              </button>
            ) : (
              <button key="save" ref={saveButton} type="button" disabled={saving || !dirty} onClick={() => void save()}>
                {saving ? texts.editor.saving : texts.editor.save}
              </button>
            )}
          </div>
        </>
      )}
    </fieldset>
  );
}

interface QuestionCardProps {
  number: number;
  question: DraftQuestion;
  readOnly: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canDuplicate: boolean;
  onChange(change: Partial<Question>): void;
  onMove(offset: -1 | 1): void;
  onDuplicate(): void;
  onDelete(): void;
}

function QuestionCard(props: QuestionCardProps) {
  const { number, question, readOnly, onChange } = props;
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState(false);

  const chooseImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setImageError(false);
    try {
      onChange({ imageId: await uploadImage(file) });
    } catch {
      setImageError(true);
    }
    setUploading(false);
  };

  const setAnswer = (index: number, text: string) =>
    onChange({ answers: question.answers.map((answer, i) => (i === index ? text : answer)) });

  const removeAnswer = (index: number) => {
    const correctIndex =
      question.correctIndex === index ? 0 : question.correctIndex > index ? question.correctIndex - 1 : question.correctIndex;
    onChange({ answers: question.answers.filter((_, i) => i !== index), correctIndex });
  };

  return (
    <section className="card stack" aria-label={texts.editor.question(number)}>
      <div className="row">
        <h2>{texts.editor.question(number)}</h2>
        <span className="spacer" />
        {!readOnly && (
          <>
            <button type="button" className="quiet small" disabled={!props.canMoveUp} onClick={() => props.onMove(-1)} aria-label={texts.editor.moveUp} title={texts.editor.moveUp}>
              ↑
            </button>
            <button type="button" className="quiet small" disabled={!props.canMoveDown} onClick={() => props.onMove(1)} aria-label={texts.editor.moveDown} title={texts.editor.moveDown}>
              ↓
            </button>
            <button type="button" className="quiet small" disabled={!props.canDuplicate} onClick={props.onDuplicate}>
              {texts.editor.duplicate}
            </button>
            <button type="button" className="quiet danger small" onClick={props.onDelete}>
              {texts.editor.deleteQuestion}
            </button>
          </>
        )}
      </div>

      <label>
        {texts.editor.questionText}
        <textarea
          value={question.text}
          onChange={(event) => onChange({ text: event.target.value })}
          maxLength={MAX_QUESTION_LENGTH}
          rows={2}
        />
      </label>

      <div className="row">
        {question.imageId && <img className="thumbnail" src={imageUrl(question.imageId)} alt="" />}
        {!readOnly && (
          <>
            <button type="button" className="quiet" disabled={uploading} onClick={() => fileInput.current?.click()}>
              {uploading ? texts.editor.uploading : question.imageId ? texts.editor.replaceImage : texts.editor.addImage}
            </button>
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={(event) => void chooseImage(event)} />
            {question.imageId && (
              <button type="button" className="quiet" onClick={() => onChange({ imageId: undefined })}>
                {texts.editor.removeImage}
              </button>
            )}
          </>
        )}
        <span className="spacer" />
        <label className="inline">
          {texts.editor.timeLimit}
          <select value={question.timeLimitSeconds} onChange={(event) => onChange({ timeLimitSeconds: Number(event.target.value) })}>
            {TIME_LIMITS_SECONDS.map((seconds) => (
              <option key={seconds} value={seconds}>
                {texts.editor.seconds(seconds)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {imageError && (
        <p className="error" role="alert">
          {texts.editor.imageFailed}
        </p>
      )}

      <div className="answers" role="radiogroup" aria-label={texts.editor.correct}>
        <div className="row muted answers-head">
          <span>{texts.editor.correct}</span>
          <span>{texts.editor.answers}</span>
        </div>
        {question.answers.map((answer, index) => (
          <div key={index} className={`row answer-row answer-${index}`}>
            <input
              type="radio"
              name={`correct-${question.key}`}
              checked={question.correctIndex === index}
              onChange={() => onChange({ correctIndex: index })}
              aria-label={texts.editor.markCorrect(index + 1)}
            />
            <span className="chip" aria-hidden="true" />
            <input
              className="grow"
              value={answer}
              onChange={(event) => setAnswer(index, event.target.value)}
              maxLength={MAX_ANSWER_LENGTH}
              placeholder={texts.editor.answer(index + 1)}
              aria-label={texts.editor.answer(index + 1)}
            />
            {!readOnly && question.answers.length > MIN_ANSWERS && (
              <button type="button" className="quiet small" onClick={() => removeAnswer(index)} aria-label={texts.editor.removeAnswer(index + 1)} title={texts.editor.removeAnswer(index + 1)}>
                ✕
              </button>
            )}
          </div>
        ))}
        {!readOnly && question.answers.length < MAX_ANSWERS && (
          <button type="button" className="quiet small" onClick={() => onChange({ answers: [...question.answers, ""] })}>
            + {texts.editor.addAnswer}
          </button>
        )}
      </div>
    </section>
  );
}
