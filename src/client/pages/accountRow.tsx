/** The frame of a row on "Mitt konto", and what stands in it. */
import type { KeyboardEvent, ReactNode } from "react";

export type AccountRow = "name" | "password" | "assistants" | "delete";

/** The frame of a row; Escape closes it when it is open. */
export function Row({ row, open, busy, onCancel, children }: { row: AccountRow; open?: AccountRow; busy: boolean; onCancel(): void; children: ReactNode }) {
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

export function Closed({ row, label, value, button, danger, onOpen }: ClosedProps) {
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

export const Notice = ({ text }: { text?: string }) => <div className="row-status" role="status">{text && <p className="notice">{text}</p>}</div>;
export const Alert = ({ text }: { text?: string }) => <div className="row-status" role="alert">{text && <p className="error">{text}</p>}</div>;
