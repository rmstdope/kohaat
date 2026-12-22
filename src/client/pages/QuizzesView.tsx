import { type ChangeEvent, useRef } from "react";
import { Link } from "react-router";
import { type Row, hasChoice } from "../quizList";
import { texts } from "../texts";

/** What is said inside one row: who sees it now, or why something could not be done. */
export interface Line {
  quizId: number;
  kind: "sharing" | "failed";
  text: string;
}

interface RowActions {
  onStart(row: Row): void;
  onExport(row: Row): void;
  onChoose(row: Row, shared: boolean): void;
  onStopSharing(row: Row): void;
  onKeepSharing(row: Row): void;
  onAskDelete(row: Row): void;
  onDelete(row: Row): void;
  onCancelDelete(): void;
}

export interface QuizzesViewProps extends RowActions {
  /** Undefined until the list has been read. */
  rows: Row[] | undefined;
  /** Greets the account that was just made. */
  welcome?: string;
  error?: string;
  notice?: string;
  line?: Line;
  /** The quiz whose sharing the admin is being asked about. */
  asking?: number;
  /** The quiz whose deletion is being confirmed. */
  deleting?: number;
  onImport(file: File): void;
}

export function QuizzesView(props: QuizzesViewProps) {
  const { rows, welcome, error, notice, onImport } = props;
  const fileInput = useRef<HTMLInputElement>(null);

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) onImport(file);
  };

  const list = (group: Row[]) => (
    <ul className="rows">
      {group.map((row) => (
        <QuizRow key={row.id} {...props} row={row} />
      ))}
    </ul>
  );
  const mine = rows?.filter((row) => row.group === "mine") ?? [];
  const others = rows?.filter((row) => row.group === "others") ?? [];
  const othersPrivate = rows?.filter((row) => row.group === "private") ?? [];

  return (
    <>
      {/* Always here, so that what appears in it is read out. */}
      <div className="row-status" role="status">
        {welcome && <p className="notice">{welcome}</p>}
      </div>
      <div className="row">
        <h1 className="page-title">{texts.quizzes.title}</h1>
        <button type="button" className="quiet" onClick={() => fileInput.current?.click()}>
          {texts.quizzes.import}
        </button>
        <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={chooseFile} />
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

      {rows === undefined ? (
        !error && <p>{texts.loading}</p>
      ) : (
        <>
          {mine.length === 0 ? <p>{texts.quizzes.empty}</p> : list(mine)}
          <h2 className="group-title">{texts.quizzes.sharedByOthers}</h2>
          {others.length === 0 ? <p>{texts.quizzes.noneShared}</p> : list(others)}
          {othersPrivate.length > 0 && (
            <>
              <h2 className="group-title">{texts.quizzes.othersPrivate}</h2>
              {list(othersPrivate)}
            </>
          )}
        </>
      )}
    </>
  );
}

function QuizRow(props: QuizzesViewProps & { row: Row }) {
  const { row, line, asking, deleting } = props;
  const titleId = `quiz-${row.id}-title`;
  const asked = asking === row.id;

  return (
    <li
      className="card"
      data-quiz={row.id}
      onKeyDown={(event) => {
        if (asked && event.key === "Escape") props.onKeepSharing(row);
      }}
    >
      <div className="quiz-head">
        <div className="quiz-title">
          <strong id={titleId}>{row.title}</strong>
          <div className="muted">
            {texts.quizzes.questionCount(row.questionCount)}
            {!row.own && row.ownerName && ` · ${texts.quizzes.by(row.ownerName)}`}
          </div>
          {row.description && <div>{row.description}</div>}
        </div>
        {hasChoice(row) && (
          <div className="sharing-choice" role="radiogroup" aria-labelledby={titleId}>
            {[false, true].map((shared) => (
              <label key={String(shared)} className="segment">
                <input
                  type="radio"
                  name={`sharing-${row.id}`}
                  value={shared ? "shared" : "private"}
                  checked={row.shared === shared}
                  // Not `disabled`, which would take the focus away while the change is made.
                  aria-disabled={row.pending || undefined}
                  onChange={() => {
                    if (!row.pending) props.onChoose(row, shared);
                  }}
                />
                {shared ? texts.quizzes.shared : texts.quizzes.private}
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="row-status" role="status">
        {line?.quizId === row.id && <p className={line.kind === "failed" ? "error" : "notice"}>{line.text}</p>}
      </div>

      {asked && row.ownerName !== null && (
        <div className="row sharing-question">
          <span className="quiz-title">{texts.quizzes.confirmStop(row.title, row.ownerName)}</span>
          <button type="button" onClick={() => props.onStopSharing(row)}>
            {texts.quizzes.confirmStopYes}
          </button>
          <button type="button" className="quiet" onClick={() => props.onKeepSharing(row)}>
            {texts.quizzes.cancel}
          </button>
        </div>
      )}

      <div className="row row-actions">
        <button type="button" disabled={row.questionCount === 0} onClick={() => props.onStart(row)}>
          {texts.quizzes.start}
        </button>
        <Link to={`/quizzes/${row.id}`} className="button quiet">
          {row.canEdit ? texts.quizzes.edit : texts.quizzes.view}
        </Link>
        <button type="button" className="quiet" onClick={() => props.onExport(row)}>
          {texts.quizzes.export}
        </button>
        {row.canEdit && (
          <button type="button" className="quiet danger" onClick={() => props.onAskDelete(row)}>
            {texts.quizzes.delete}
          </button>
        )}
      </div>

      {deleting === row.id && (
        <div className="row">
          <span className="quiz-title">{texts.quizzes.confirmDelete(row.title)}</span>
          <button type="button" className="danger" onClick={() => props.onDelete(row)}>
            {texts.quizzes.confirmYes}
          </button>
          <button type="button" className="quiet" onClick={props.onCancelDelete}>
            {texts.quizzes.cancel}
          </button>
        </div>
      )}
    </li>
  );
}
