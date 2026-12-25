import type { ComponentProps } from "react";
import { Navigate, useNavigate } from "react-router";
import { useAuth } from "../auth";
import { texts } from "../texts";
import { CodeView } from "./CodePage";
import type { ForgotState } from "./ForgotPage";
import { useCodeForm } from "./useCodeForm";
import { PendingPage, usePendingReset } from "./usePendingReset";

export function ResetCodePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { reset, failure } = usePendingReset();
  const startOver = (why: ForgotState["why"]) => void navigate("/login/email/forgot", { state: { why } satisfies ForgotState });
  const form = useCodeForm({
    paths: { check: "/api/email/reset/code", resend: "/api/email/reset/resend" },
    gone: "reset-gone",
    onGone: () => startOver("gone"),
  });

  if (user) return <Navigate to="/quizzes" replace />;
  if (reset === null) return <Navigate to="/login/email/forgot" replace />;
  if (reset === undefined) return <PendingPage failure={failure} />;
  // The code has been typed already.
  if (reset.stage === "password") return <Navigate to="/login/email/forgot/password" replace />;
  if (reset.stage === "late") return <Navigate to="/login/email/forgot" state={{ why: "late" } satisfies ForgotState} replace />;

  return (
    <ResetCodeView
      email={reset.email}
      code={form.code}
      error={form.error}
      busy={form.busy}
      resent={form.resent}
      waiting={form.waiting}
      codeRef={form.codeRef}
      onCode={form.setCode}
      onSubmit={() => void form.submit(() => void navigate("/login/email/forgot/password"))}
      onResend={() => void form.resend()}
      onChangeAddress={() => void navigate("/login/email/forgot")}
    />
  );
}

export function ResetCodeView(props: Omit<ComponentProps<typeof CodeView>, "unconfirmed" | "sentence" | "resentLine" | "backTo">) {
  return <CodeView {...props} sentence={texts.reset.codeSent} resentLine={texts.reset.resent} backTo="/login/email" />;
}
