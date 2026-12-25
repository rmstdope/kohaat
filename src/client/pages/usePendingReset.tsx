import { useEffect, useState } from "react";
import type { PendingReset } from "../../shared/api";
import { api, errorMessage } from "../api";
import { draft } from "../signupDraft";
import { texts } from "../texts";

/** What this browser has asked for, as the server knows it, so that a reload stays where it was. */
export function usePendingReset() {
  /** Undefined until the server has been asked, null when nothing is waiting here. */
  const [reset, setReset] = useState<PendingReset | null>();
  const [failure, setFailure] = useState<string>();

  useEffect(() => {
    api<{ reset: PendingReset | null }>("GET", "/api/email/reset").then(
      (answer) => {
        // Going back leads to pages that are to have the address still there.
        if (answer.reset) draft.email = answer.reset.email;
        setReset(answer.reset);
      },
      (caught) => setFailure(errorMessage(caught)),
    );
  }, []);

  return { reset, failure };
}

export function PendingPage({ failure }: { failure?: string }) {
  return (
    <main className="centered" role="status">
      {failure ? <p className="error">{failure}</p> : texts.loading}
    </main>
  );
}
