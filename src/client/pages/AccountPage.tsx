import { useNavigate } from "react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { type AccountDetails, type User } from "../../shared/api";
import { isPassword, nameProblem } from "../../shared/signup";
import { ApiError, api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { draft } from "../signupDraft";
import { texts } from "../texts";
import { AccountView, type AccountRow, namesMatch } from "./AccountView";

/** Where the keyboard focus is to go once the page has been drawn again. */
type Focus = "name-button" | "password-button" | "delete-button" | "name-input" | "current-input" | "next-input" | "typed-input";

const FIRST_FIELD: Record<AccountRow, Focus> = { name: "name-input", password: "current-input", delete: "typed-input" };
const BUTTON: Record<AccountRow, Focus> = { name: "name-button", password: "password-button", delete: "delete-button" };

/** "Mitt konto": the name others see, the password, and whether the account exists. */
export function AccountPage() {
  const { refresh, logout } = useAuth();
  const navigate = useNavigate();
  const [details, setDetails] = useState<AccountDetails>();
  const [loadError, setLoadError] = useState<string>();
  const [open, setOpen] = useState<AccountRow>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ row: "name" | "password"; text: string }>();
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
    api<AccountDetails>("GET", "/api/account").then(setDetails, (caught) => setLoadError(errorMessage(caught)));
  }, []);

  useEffect(() => {
    if (!focus || busy) return;
    const element = document.querySelector<HTMLInputElement | HTMLButtonElement>(`[data-focus="${focus}"]`);
    if (!element) return;
    element.focus();
    if (focus === "name-input") (element as HTMLInputElement).select();
    setFocus(undefined);
  }, [focus, busy, open, details]);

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
  }, []);

  const openRow = (row: AccountRow) => {
    if (busy) return;
    clear();
    setNotice(undefined);
    setName(details?.name ?? "");
    setOpen(row);
    setFocus(FIRST_FIELD[row]);
  };

  const cancel = () => {
    if (busy || !open) return;
    clear();
    setOpen(undefined);
    setFocus(BUTTON[open]);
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
        await api("PUT", "/api/account/password", { current, password: next });
        clear();
        setOpen(undefined);
        setNotice({ row: "password", text: texts.account.password.changed });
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

  return (
    <AccountView
      details={details}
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
