import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate } from "react-router";
import type { AccountSummary } from "../../shared/api";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { texts } from "../texts";
import { AccountsView } from "./AccountsView";

/** Where the keyboard focus is to go once the list has been drawn again. */
type Focus = { accountId: number; selector: ".confirm-delete" | ".ask-delete" } | "notice";

export function AdminPage() {
  const { user: me } = useAuth();
  const [accounts, setAccounts] = useState<AccountSummary[]>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [asking, setAsking] = useState<number>();
  const [failed, setFailed] = useState(false);
  const [focus, setFocus] = useState<Focus>();
  const noticeRef = useRef<HTMLDivElement>(null);
  /** A second press while a deletion is under way does nothing. */
  const deleting = useRef(false);
  const isAdmin = me?.isAdmin ?? false;

  const load = useCallback(async () => {
    const result = await api<{ accounts: AccountSummary[] }>("GET", "/api/users");
    setAccounts(result.accounts);
  }, []);

  useEffect(() => {
    if (isAdmin) load().catch((caught) => setError(errorMessage(caught)));
  }, [isAdmin, load]);

  useEffect(() => {
    if (focus === "notice") noticeRef.current?.focus();
    else if (focus) document.querySelector<HTMLElement>(`[data-account="${focus.accountId}"] ${focus.selector}`)?.focus();
  }, [focus]);

  if (!me?.isAdmin) return <Navigate to="/quizzes" replace />;

  const remove = async (account: AccountSummary) => {
    if (deleting.current) return;
    deleting.current = true;
    setFailed(false);
    try {
      await api("DELETE", `/api/users/${account.id}`);
      setAccounts((previous) => previous?.filter((other) => other.id !== account.id));
      setAsking(undefined);
      setNotice(texts.admin.deleted(account.fullName));
      setFocus("notice");
    } catch {
      setFailed(true);
    }
    deleting.current = false;
  };

  return (
    <AccountsView
      accounts={accounts}
      me={me.id}
      error={error}
      notice={notice}
      noticeRef={noticeRef}
      asking={asking}
      failed={failed}
      onAsk={(account) => {
        setNotice(undefined);
        setFailed(false);
        setAsking(account.id);
        setFocus({ accountId: account.id, selector: ".confirm-delete" });
      }}
      onDelete={(account) => void remove(account)}
      onCancel={(account) => {
        setFailed(false);
        setAsking(undefined);
        setFocus({ accountId: account.id, selector: ".ask-delete" });
      }}
    />
  );
}
