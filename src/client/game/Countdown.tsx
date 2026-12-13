import { useEffect, useState } from "react";

/** The time left of a phase, as measured on this device from when the view arrived. */
export interface Deadline {
  /** performance.now() at which the phase ends. */
  endsAt: number;
  totalMs: number;
}

export function deadlineFrom(remainingMs: number, totalMs: number): Deadline {
  return { endsAt: performance.now() + remainingMs, totalMs };
}

function useRemaining(deadline: Deadline): number {
  const [remaining, setRemaining] = useState(() => Math.max(deadline.endsAt - performance.now(), 0));
  useEffect(() => {
    const update = () => setRemaining(Math.max(deadline.endsAt - performance.now(), 0));
    update();
    const timer = setInterval(update, 100);
    return () => clearInterval(timer);
  }, [deadline]);
  return remaining;
}

/** A bar that empties as the time runs out. */
export function CountdownBar({ deadline }: { deadline: Deadline }) {
  const remaining = useRemaining(deadline);
  const fraction = deadline.totalMs > 0 ? Math.min(remaining / deadline.totalMs, 1) : 0;
  return (
    <div className="countdown-bar" aria-hidden="true">
      <div style={{ width: `${fraction * 100}%` }} />
    </div>
  );
}

/** Whole seconds left, counted so that 0 only shows when the time is up. */
export function CountdownNumber({ deadline }: { deadline: Deadline }) {
  const remaining = useRemaining(deadline);
  return <span className="countdown-number">{Math.ceil(remaining / 1000)}</span>;
}
