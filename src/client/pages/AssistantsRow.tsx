/** The row on "Mitt konto" for AI assistants: how one is connected, and those that are. */
import type { AssistantConnection } from "../../shared/api";
import { texts } from "../texts";
import { Alert, type AccountRow, Closed, Notice, Row } from "./accountRow";

export interface AssistantsProps {
  /** The newest first. */
  assistants: AssistantConnection[];
  /** "Anslut en till" has been pressed. */
  addMore: boolean;
  /** The address an assistant is given. */
  address: string;
  copied?: "yes" | "failed";
  /** The one being disconnected. */
  cutting?: number;
  /** It could not be disconnected. */
  assistantsError?: string;
  /** What "i dag" is judged by. */
  now: number;
  onCopy(): void;
  onAddMore(): void;
  onDisconnect(assistant: AssistantConnection): void;
}

interface AssistantsRowProps extends AssistantsProps {
  open?: AccountRow;
  busy: boolean;
  /** An assistant has just been disconnected. */
  disconnected?: string;
  onOpen(row: AccountRow): void;
  onCancel(): void;
}

const date = new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "long", year: "numeric" });

export const assistantName = (assistant: AssistantConnection) => assistant.name ?? texts.account.assistants.unnamed;

function history({ connectedAt, lastUsedAt }: AssistantConnection, now: number): string {
  const words = texts.account.assistants;
  const used =
    lastUsedAt === null
      ? words.unused
      : new Date(lastUsedAt).toDateString() === new Date(now).toDateString()
        ? words.usedToday
        : words.used(date.format(lastUsedAt));
  return `${words.since(date.format(connectedAt))} ${used}`;
}

function Steps({ address, copied, onCopy }: AssistantsProps) {
  const words = texts.account.assistants;
  return (
    <ol className="steps">
      <li>
        {words.copyStep}
        <div className="copy">
          <code data-address="">{address}</code>
          <button type="button" className="quiet" data-focus="copy" onClick={onCopy}>
            <span aria-live="polite">{copied === "yes" ? words.copied : words.copy}</span>
          </button>
        </div>
        <div className="row-status" role="alert">
          {copied === "failed" && <p className="problem">{words.copyFailed}</p>}
        </div>
      </li>
      <li>{words.addStep}</li>
      <li>{words.allowStep}</li>
    </ol>
  );
}

export function AssistantsRow(props: AssistantsRowProps) {
  const { assistants, addMore, open, busy, cutting, disconnected } = props;
  const words = texts.account.assistants;
  const count = assistants.length;
  const close = (
    <button type="button" className="quiet" disabled={busy} onClick={props.onCancel}>
      {words.close}
    </button>
  );
  return (
    <Row row="assistants" open={open} busy={busy} onCancel={props.onCancel}>
      {open !== "assistants" ? (
        <>
          <Closed
            row="assistants"
            label={words.label}
            value={count === 0 ? words.intro : words.count(count)}
            button={count === 0 ? words.connect : words.show}
            onOpen={props.onOpen}
          />
          <Notice text={disconnected} />
        </>
      ) : count === 0 ? (
        <>
          <h2 id="account-assistants">{words.label}</h2>
          <p className="account-value">{words.about}</p>
          <Steps {...props} />
          <div className="row">{close}</div>
        </>
      ) : (
        <>
          <h2 id="account-assistants">{words.label}</h2>
          <Alert text={props.assistantsError} />
          <Notice text={disconnected} />
          <p className="account-value">{assistants.some((assistant) => assistant.canChange) ? words.connected : words.connectedReading}</p>
          {assistants.map((assistant) => (
            <div key={assistant.id} className="connection">
              <div>
                <strong id={`assistant-${assistant.id}`}>{assistantName(assistant)}</strong>
                <span className="muted small-text">{history(assistant, props.now)}</span>
                {!assistant.canChange && <span className="small-text only-reads">{words.onlyReads}</span>}
              </div>
              <button
                type="button"
                className="quiet danger"
                data-focus={`cut-${assistant.id}`}
                aria-describedby={`assistant-${assistant.id}`}
                disabled={cutting === assistant.id}
                onClick={() => props.onDisconnect(assistant)}
              >
                {cutting === assistant.id ? words.disconnecting : words.disconnect}
              </button>
            </div>
          ))}
          {addMore && (
            <div className="connection-more">
              <strong>{words.more}</strong>
              <Steps {...props} />
            </div>
          )}
          <div className="row">
            {!addMore && (
              <button type="button" className="quiet" disabled={busy} onClick={props.onAddMore}>
                {words.more}
              </button>
            )}
            {close}
          </div>
        </>
      )}
    </Row>
  );
}
