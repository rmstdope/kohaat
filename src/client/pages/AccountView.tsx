import type { KeyboardEvent, ReactNode } from "react";
import { Link } from "react-router";
import type { AccountDetails } from "../../shared/api";
import { texts } from "../texts";
import { PasswordField } from "./PasswordField";

export type AccountRow = "name" | "password" | "delete";

export interface AccountViewProps {
  /** Undefined until it has been read. */
  details?: AccountDetails;
  /** It could not be read. */
  loadError?: string;
  /** The one row that is open. */
  open?: AccountRow;
  /** Something is being saved or deleted. */
  busy: boolean;
  /** What has just been done, in the row it was done in. */
  notice?: { row: "name" | "password"; text: string };
  name: string;
  nameProblem?: "missing" | "long";
  /** The name could not be saved. */
  nameError?: string;
  current: string;
  next: string;
  currentProblem?: string;
  nextProblem?: boolean;
  /** The password could not be saved, or too many were wrong. */
  passwordError?: string;
  typed: string;
  /** The account could not be deleted. */
  removeError?: string;
  onOpen(row: AccountRow): void;
  onCancel(): void;
  onName(value: string): void;
  onSaveName(): void;
  onCurrent(value: string): void;
  onNext(value: string): void;
  onSavePassword(): void;
  onForgot(): void;
  onTyped(value: string): void;
  onRemove(): void;
}

/** Whether what was written is the name, whatever its capitals and the spaces around it. */
export function namesMatch(typed: string, name: string): boolean {
  const lower = (value: string) => value.trim().toLocaleLowerCase("sv");
  return lower(name) !== "" && lower(typed) === lower(name);
}

export function AccountView(props: AccountViewProps) {
  const { details, loadError } = props;
  return (
    <>
      <h1>{texts.account.title}</h1>
      {details === undefined ? (
        <div role="status">{loadError ? <p className="error">{loadError}</p> : <p>{texts.loading}</p>}</div>
      ) : (
        <div className="stack">
          <NameRow {...props} details={details} />
          <PasswordRow {...props} details={details} />
          <RemoveRow {...props} details={details} />
        </div>
      )}
    </>
  );
}

interface RowProps extends AccountViewProps {
  details: AccountDetails;
}

/** The frame of a row; Escape closes it when it is open. */
function Row({ row, open, busy, onCancel, children }: { row: AccountRow; open?: AccountRow; busy: boolean; onCancel(): void; children: ReactNode }) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (open === row && !busy && event.key === "Escape") onCancel();
  };
  return (
    <section className="card stack account-row" data-row={row} aria-labelledby={`account-${row}`} onKeyDown={onKeyDown}>
      {children}
    </section>
  );
}

interface ClosedProps {
  row: AccountRow;
  label: string;
  value: ReactNode;
  button?: string;
  /** The button takes something away. */
  danger?: boolean;
  onOpen(row: AccountRow): void;
}

function Closed({ row, label, value, button, danger, onOpen }: ClosedProps) {
  return (
    <div className="row account-head">
      <div className="grow">
        <h2 id={`account-${row}`}>{label}</h2>
        <p className="account-value muted">{value}</p>
      </div>
      {button && (
        <button type="button" className={danger ? "quiet danger" : "quiet"} aria-expanded="false" aria-describedby={`account-${row}`} data-focus={`${row}-button`} onClick={() => onOpen(row)}>
          {button}
        </button>
      )}
    </div>
  );
}

const Notice = ({ text }: { text?: string }) => <div className="row-status" role="status">{text && <p className="notice">{text}</p>}</div>;
const Alert = ({ text }: { text?: string }) => <div className="row-status" role="alert">{text && <p className="error">{text}</p>}</div>;

function NameRow(props: RowProps) {
  const { details, open, busy, name, nameProblem, nameError } = props;
  const words = texts.account.name;
  return (
    <Row row="name" open={open} busy={busy} onCancel={props.onCancel}>
      {open === "name" ? (
        <>
          <h2 id="account-name">{words.label}</h2>
          <Alert text={nameError} />
          <form
            className="stack"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) props.onSaveName();
            }}
          >
            <div className="field">
              <label htmlFor="account-name-input">{words.field}</label>
              <input
                id="account-name-input"
                name="name"
                data-focus="name-input"
                autoComplete="name"
                value={name}
                aria-invalid={nameProblem ? true : undefined}
                aria-describedby="account-name-hint"
                onChange={(event) => props.onName(event.target.value)}
              />
              <span className="hint" id="account-name-hint">
                {words.hint}
              </span>
              <div className="row-status" role="alert">
                {nameProblem && <p className="problem">{words.problems[nameProblem]}</p>}
              </div>
            </div>
            <div className="row">
              <button type="submit" disabled={busy}>
                {busy ? words.saving : words.save}
              </button>
              <button type="button" className="quiet" disabled={busy} onClick={props.onCancel}>
                {words.cancel}
              </button>
            </div>
          </form>
        </>
      ) : (
        <>
          <Closed row="name" label={words.label} value={details.name} button={words.change} onOpen={props.onOpen} />
          <Notice text={props.notice?.row === "name" ? props.notice.text : undefined} />
        </>
      )}
    </Row>
  );
}

function PasswordRow(props: RowProps) {
  const { details, open, busy, current, next } = props;
  const words = texts.account.password;
  return (
    <Row row="password" open={open} busy={busy} onCancel={props.onCancel}>
      {open === "password" ? (
        <>
          <h2 id="account-password">{words.label}</h2>
          <Alert text={props.passwordError} />
          <form
            className="stack"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) props.onSavePassword();
            }}
          >
            {/* Tells a password manager whose password this is. */}
            <input type="email" name="email" autoComplete="username" hidden value={details.email} readOnly />
            <PasswordField
              value={current}
              autoComplete="current-password"
              name="current-password"
              focusKey="current-input"
              label={words.current}
              problem={props.currentProblem}
              onChange={props.onCurrent}
            />
            <p className="account-forgot">
              {words.forgot}
              <button type="button" className="linkish" disabled={busy} onClick={props.onForgot}>
                {words.forgotLink}
              </button>
            </p>
            <PasswordField
              value={next}
              autoComplete="new-password"
              name="new-password"
              focusKey="next-input"
              label={words.next}
              hint={texts.email.passwordHint}
              problem={props.nextProblem ? words.problems.short : undefined}
              onChange={props.onNext}
            />
            <div className="row">
              <button type="submit" disabled={busy}>
                {busy ? words.saving : words.save}
              </button>
              <button type="button" className="quiet" disabled={busy} onClick={props.onCancel}>
                {words.cancel}
              </button>
            </div>
          </form>
        </>
      ) : (
        <>
          <Closed
            row="password"
            label={words.label}
            value={details.hasPassword ? words.hidden : words.none}
            button={details.hasPassword ? words.change : undefined}
            onOpen={props.onOpen}
          />
          <Notice text={props.notice?.row === "password" ? props.notice.text : undefined} />
        </>
      )}
    </Row>
  );
}

function RemoveRow(props: RowProps) {
  const { details, open, busy, typed } = props;
  const words = texts.account.remove;
  if (open !== "delete") {
    return (
      <Row row="delete" open={open} busy={busy} onCancel={props.onCancel}>
        <Closed
          row="delete"
          label={words.label}
          value={details.isAdmin ? words.admin : words.intro}
          button={details.isAdmin ? undefined : words.button}
          danger
          onOpen={props.onOpen}
        />
      </Row>
    );
  }
  const ready = namesMatch(typed, details.name);
  return (
    <Row row="delete" open={open} busy={busy} onCancel={props.onCancel}>
      <h2 id="account-delete">{words.label}</h2>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !busy) props.onRemove();
        }}
      >
        <p className="account-value">{words.gone(details.quizCount, details.sharedCount)}</p>
        {details.quizCount > 0 && (
          <p className="account-value">
            {words.keep}
            <Link to="/quizzes">{words.keepLink}</Link>.
          </p>
        )}
        <Alert text={props.removeError} />
        <div className="field">
          <label htmlFor="account-typed">{words.type(details.name)}</label>
          <input
            id="account-typed"
            name="confirm"
            data-focus="typed-input"
            autoComplete="off"
            value={typed}
            onChange={(event) => props.onTyped(event.target.value)}
          />
        </div>
        <div className="row">
          <button type="submit" className="danger" disabled={!ready || busy}>
            {busy ? words.removing : words.yes}
          </button>
          <button type="button" className="quiet" disabled={busy} onClick={props.onCancel}>
            {words.cancel}
          </button>
        </div>
      </form>
    </Row>
  );
}
