import type { Ref } from "react";
import type { AccountSummary } from "../../shared/api";
import { texts } from "../texts";

export interface AccountsViewProps {
  /** Undefined until the list has been read. */
  accounts: AccountSummary[] | undefined;
  /** The logged-in account's id. */
  me: number;
  /** The list could not be read. */
  error?: string;
  /** Says which account was just deleted. */
  notice?: string;
  noticeRef?: Ref<HTMLDivElement>;
  /** The account whose deletion is being confirmed. */
  asking?: number;
  /** The deletion asked about did not succeed. */
  failed?: boolean;
  onAsk(account: AccountSummary): void;
  onDelete(account: AccountSummary): void;
  onCancel(account: AccountSummary): void;
}

export function AccountsView(props: AccountsViewProps) {
  const { accounts, error, notice, noticeRef } = props;
  return (
    <>
      <h1>{texts.admin.title}</h1>
      {accounts === undefined ? (
        <div role="status">{error ? <p className="error">{error}</p> : <p>{texts.loading}</p>}</div>
      ) : (
        <>
          {/* Always here, so that what appears in it is read out; focus moves to it. */}
          <div className="row-status" role="status" tabIndex={-1} ref={noticeRef}>
            {notice && <p className="notice">{notice}</p>}
          </div>
          <ul className="rows">
            {accounts.map((account) => (
              <AccountRow key={account.id} {...props} account={account} />
            ))}
          </ul>
          {accounts.length === 1 && <p>{texts.admin.alone}</p>}
        </>
      )}
    </>
  );
}

function AccountRow(props: AccountsViewProps & { account: AccountSummary }) {
  const { account, me, asking, failed } = props;
  const asked = asking === account.id;

  return (
    <li
      className="card"
      data-account={account.id}
      onKeyDown={(event) => {
        if (asked && event.key === "Escape") props.onCancel(account);
      }}
    >
      <div className="row">
        <div className="account">
          <div className="row">
            <strong>{account.fullName}</strong>
            {account.isAdmin && <span className="badge">{texts.admin.adminBadge}</span>}
            {account.id === me && <span className="muted">({texts.admin.you})</span>}
          </div>
          <div className="muted">{account.email}</div>
          <div className="muted">{texts.admin.count(account.quizCount, account.sharedCount)}</div>
        </div>
        {account.id !== me && (
          <button type="button" className="quiet danger ask-delete" onClick={() => props.onAsk(account)}>
            {texts.admin.delete}
          </button>
        )}
      </div>
      {asked && (
        <>
          <div className="row">
            <span className="account">
              {texts.admin.confirmDelete(account.fullName, account.name, account.quizCount, account.sharedCount)}
            </span>
            <button type="button" className="danger confirm-delete" onClick={() => props.onDelete(account)}>
              {texts.admin.confirmYes}
            </button>
            <button type="button" className="quiet" onClick={() => props.onCancel(account)}>
              {texts.admin.cancel}
            </button>
          </div>
          <div className="row-status" role="alert">
            {failed && <p className="error">{texts.unknownError}</p>}
          </div>
        </>
      )}
    </li>
  );
}
