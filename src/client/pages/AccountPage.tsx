import { useNavigate } from "react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { type AccountDetails, type AssistantConnection, type NewPasswordResponse, type User } from "../../shared/api";
import { isPassword, nameProblem } from "../../shared/signup";
import { ApiError, api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { draft } from "../signupDraft";
import { texts } from "../texts";
import { AccountView, type AccountRow, namesMatch } from "./AccountView";
import { assistantName } from "./AssistantsRow";

/** Where the keyboard focus is to go once the page has been drawn again. */
type Focus = `${AccountRow}-button` | "name-input" | "current-input" | "next-input" | "typed-input" | "copy" | `cut-${number}`;

const FIRST_FIELD: Record<Exclude<AccountRow, "assistants">, Focus> = { name: "name-input", password: "current-input", delete: "typed-input" };
/** How long "Kopierad" stands. */
const COPIED_MS = 3000;

/** "Mitt konto": the name others see, the password, AI assistants, and whether the account exists. */
export function AccountPage() {
  const { refresh, logout } = useAuth();
  const navigate = useNavigate();
  const [details, setDetails] = useState<AccountDetails>();
  const [loadError, setLoadError] = useState<string>();
  const [open, setOpen] = useState<AccountRow>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ row: "name" | "password" | "assistants"; text: string }>();
  const [assistants, setAssistants] = useState<AssistantConnection[]>();
  const [addMore, setAddMore] = useState(false);
  const [copied, setCopied] = useState<"yes" | "failed">();
  const [cutting, setCutting] = useState<number>();
  const [assistantsError, setAssistantsError] = useState<string>();
  /** Takes "Kopierad" away again. */
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [focus, setFocus] = useState<Focus>();
  const [name, setName] = useState("");
  const [nameProblemKind, setNameProblem] = useState<"missing" | "long">();
  const [nameError, setNameError] = useState<string>();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [currentProblem, setCurrentProblem] = useState<string>();
  const [nextProblem, setNextProblem] = useState(false);
  const [passwordError, setPasswordError] = useState<string>();
  const [typed, setTyped] = useState("");
  const [removeError, setRemoveError] = useState<string>();
  /** A second press while something is under way does nothing. */
  const working = useRef(false);

  useEffect(() => {
    Promise.all([api<AccountDetails>("GET", "/api/account"), api<{ assistants: AssistantConnection[] }>("GET", "/api/account/assistants")]).then(
      ([account, connected]) => {
        setAssistants(connected.assistants);
        setDetails(account);
      },
      (caught) => setLoadError(errorMessage(caught)),
    );
    return () => clearTimeout(copiedTimer.current);
  }, []);

  useEffect(() => {
    if (!focus || busy) return;
    const element = document.querySelector<HTMLInputElement | HTMLButtonElement>(`[data-focus="${focus}"]`);
    if (!element) return;
    element.focus();
    if (focus === "name-input") (element as HTMLInputElement).select();
    setFocus(undefined);
  }, [focus, busy, open, details, addMore, assistants]);

  /** Every row starts empty when it is opened; what was typed in another is thrown away. */
  const clear = useCallback(() => {
    setNameProblem(undefined);
    setNameError(undefined);
    setCurrent("");
    setNext("");
    setCurrentProblem(undefined);
    setNextProblem(false);
    setPasswordError(undefined);
    setTyped("");
    setRemoveError(undefined);
    setAddMore(false);
    clearTimeout(copiedTimer.current);
    setCopied(undefined);
    setAssistantsError(undefined);
  }, []);

  const openRow = (row: AccountRow) => {
    if (busy) return;
    clear();
    setNotice(undefined);
    setName(details?.name ?? "");
    setOpen(row);
    const first = assistants?.[0];
    setFocus(row !== "assistants" ? FIRST_FIELD[row] : first ? `cut-${first.id}` : "copy");
  };

  const cancel = () => {
    if (busy || !open) return;
    clear();
    setOpen(undefined);
    setFocus(`${open}-button`);
  };

  /** Runs one change at a time. */
  const run = async (change: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      await change();
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const saveName = () => {
    const problem = nameProblem(name);
    setNameError(undefined);
    setNameProblem(problem);
    if (problem) {
      setFocus("name-input");
      return;
    }
    void run(async () => {
      try {
        const { user } = await api<{ user: User }>("PUT", "/api/account/name", { name });
        setDetails((previous) => previous && { ...previous, name: user.name });
        await refresh();
        clear();
        setOpen(undefined);
        setNotice({ row: "name", text: texts.account.name.changed(user.name) });
        setFocus("name-button");
      } catch (caught) {
        setNameError(errorMessage(caught));
        setFocus("name-input");
      }
    });
  };

  const savePassword = () => {
    const missing = current === "";
    const short = !isPassword(next);
    setPasswordError(undefined);
    setCurrentProblem(missing ? texts.account.password.problems.current : undefined);
    setNextProblem(short);
    if (missing || short) {
      setFocus(missing ? "current-input" : "next-input");
      return;
    }
    void run(async () => {
      try {
        const { disconnected } = await api<NewPasswordResponse>("PUT", "/api/account/password", { current, password: next });
        if (disconnected) setAssistants([]);
        clear();
        setOpen(undefined);
        const words = texts.account.password;
        setNotice({ row: "password", text: disconnected ? words.changedDisconnected : words.changed });
        setFocus("password-button");
      } catch (caught) {
        if (caught instanceof ApiError && caught.code === "password-wrong") {
          // The old one is emptied; the new one stays.
          setCurrent("");
          setCurrentProblem(caught.message);
          setFocus("current-input");
        } else if (caught instanceof ApiError && caught.code === "rate-limited") {
          setPasswordError(caught.message);
          setFocus("current-input");
        } else {
          setPasswordError(errorMessage(caught));
          setFocus("next-input");
        }
      }
    });
  };

  const forgot = () => {
    if (!details) return;
    void run(async () => {
      try {
        await logout(() => {
          // Moving on inside the app keeps the address, which the page for a forgotten password fills in.
          draft.email = details.email;
          void navigate("/login/email/forgot");
        });
      } catch (caught) {
        setPasswordError(errorMessage(caught));
        setFocus("next-input");
      }
    });
  };

  const remove = () => {
    if (!details || !namesMatch(typed, details.name)) return;
    void run(async () => {
      try {
        await api("DELETE", "/api/account");
        window.location.assign(details.quizCount > 0 ? "/?deleted" : "/?deleted=none");
        // The page is left; nothing more is to be drawn.
        await new Promise(() => {});
      } catch (caught) {
        setRemoveError(errorMessage(caught));
        setFocus("typed-input");
      }
    });
  };

  // Where an assistant is told to go: this same site.
  const address = `${window.location.origin}/mcp`;

  const copy = async () => {
    clearTimeout(copiedTimer.current);
    setCopied(undefined);
    try {
      await navigator.clipboard.writeText(address);
      setCopied("yes");
      copiedTimer.current = setTimeout(() => setCopied(undefined), COPIED_MS);
    } catch {
      setCopied("failed");
      // Marked, so that it can be copied by hand.
      const shown = document.querySelector("[data-address]");
      if (shown) window.getSelection()?.selectAllChildren(shown);
    }
  };

  const disconnect = (assistant: AssistantConnection) => {
    void run(async () => {
      setCutting(assistant.id);
      setNotice(undefined);
      setAssistantsError(undefined);
      try {
        await api("DELETE", `/api/account/assistants/${assistant.id}`);
        const left = (assistants ?? []).filter((other) => other.id !== assistant.id);
        setAssistants(left);
        const first = left[0];
        if (!first) {
          clear();
          setOpen(undefined);
        }
        setNotice({ row: "assistants", text: texts.account.assistants.disconnected(assistantName(assistant), assistant.canChange) });
        setFocus(first ? `cut-${first.id}` : "assistants-button");
      } catch (caught) {
        setAssistantsError(errorMessage(caught));
        setFocus(`cut-${assistant.id}`);
      } finally {
        setCutting(undefined);
      }
    });
  };

  return (
    <AccountView
      details={details}
      assistants={assistants ?? []}
      addMore={addMore}
      address={address}
      copied={copied}
      cutting={cutting}
      assistantsError={assistantsError}
      now={Date.now()}
      onCopy={() => void copy()}
      onAddMore={() => {
        setAddMore(true);
        setNotice(undefined);
        setAssistantsError(undefined);
        setFocus("copy");
      }}
      onDisconnect={disconnect}
      loadError={loadError}
      open={open}
      busy={busy}
      notice={notice}
      name={name}
      nameProblem={nameProblemKind}
      nameError={nameError}
      current={current}
      next={next}
      currentProblem={currentProblem}
      nextProblem={nextProblem}
      passwordError={passwordError}
      typed={typed}
      removeError={removeError}
      onOpen={openRow}
      onCancel={cancel}
      onName={setName}
      onSaveName={saveName}
      onCurrent={setCurrent}
      onNext={setNext}
      onSavePassword={savePassword}
      onForgot={forgot}
      onTyped={setTyped}
      onRemove={remove}
    />
  );
}
