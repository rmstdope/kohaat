import { useEffect, useRef, useState } from "react";
import { ApiError, api, errorMessage } from "../api";

interface CodeForm {
  /** Where the code is sent to be checked, and where a new one is asked for. */
  paths: { check: string; resend: string };
  /** Said by the server when there is nothing left to type a code for. */
  gone: "signup-gone" | "reset-gone";
  onGone(): void;
}

/** The workings of a page where a mailed code is typed. */
export function useCodeForm<Answer>({ paths, gone, onGone }: CodeForm) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [resent, setResent] = useState(false);
  /** How long until a new code may be asked for. */
  const [waitMs, setWaitMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  /** A second press while one is under way does nothing. */
  const asking = useRef(false);

  useEffect(() => {
    if (waitMs <= 0) return;
    const timer = setTimeout(() => setWaitMs(0), waitMs);
    return () => clearTimeout(timer);
  }, [waitMs]);

  useEffect(() => {
    if (error && !busy) codeRef.current?.focus();
  }, [error, busy]);

  const failed = (caught: unknown) => {
    if (caught instanceof ApiError && caught.code === gone) {
      onGone();
      return;
    }
    setResent(false);
    setError(errorMessage(caught));
    // A code that works no longer may be replaced at once.
    if (caught instanceof ApiError && (caught.code === "code-locked" || caught.code === "code-expired")) setWaitMs(0);
  };

  /** `right` is called when the code was; the button stays off while the next page comes. */
  const submit = async (right: (answer: Answer) => void) => {
    setError(undefined);
    setBusy(true);
    try {
      right(await api<Answer>("POST", paths.check, { code }));
    } catch (caught) {
      setCode("");
      failed(caught);
      setBusy(false);
    }
  };

  const resend = async () => {
    if (asking.current) return;
    asking.current = true;
    setError(undefined);
    try {
      const answer = await api<{ sent: boolean; waitMs: number }>("POST", paths.resend, {});
      setResent(answer.sent);
      setWaitMs(answer.waitMs);
      codeRef.current?.focus();
    } catch (caught) {
      failed(caught);
    }
    asking.current = false;
  };

  return { code, setCode, error, setError, resent, waiting: waitMs > 0, busy, codeRef, submit, resend };
}
