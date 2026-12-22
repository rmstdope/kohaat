import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate } from "react-router";
import type { AccountSummary } from "../../shared/api";
import { ApiError, api, errorMessage } from "../api";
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
  /** The account that could not be deleted. */
  const [failed, setFailed] = useState<number>();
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
    setFailed(undefined);
    try {
      await api("DELETE", `/api/users/${account.id}`).catch((caught) => {
        // Already deleted, for example in another tab, is as good as deleted now.
        if (!(caught instanceof ApiError && caught.code === "not-found")) throw caught;
      });
      setAccounts((previous) => previous?.filter((other) => other.id !== account.id));
      setAsking((open) => (open === account.id ? undefined : open));
      setNotice(texts.admin.deleted(account.fullName));
      setFocus("notice");
    } catch {
      setFailed(account.id);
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
      failed={failed !== undefined && failed === asking}
      onAsk={(account) => {
        setNotice(undefined);
        setFailed(undefined);
        setAsking(account.id);
        setFocus({ accountId: account.id, selector: ".confirm-delete" });
      }}
      onDelete={(account) => void remove(account)}
      onCancel={(account) => {
        setFailed(undefined);
        setAsking(undefined);
        setFocus({ accountId: account.id, selector: ".ask-delete" });
      }}
    />
  );
}
