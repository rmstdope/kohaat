import { useEffect, useState } from "react";

/** The time left of a phase, as measured on this device from when the view arrived. */
export interface Deadline {
  /** performance.now() at which the phase ends. */
  endsAt: number;
  totalMs: number;
}

/** From this many seconds left, the countdown is marked urgent for themes to style. */
const URGENT_SECONDS = 5;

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
  const urgent = deadline.totalMs > URGENT_SECONDS * 1000 && remaining <= URGENT_SECONDS * 1000;
  return (
    <div className={`countdown-bar${urgent ? " urgent" : ""}`} aria-hidden="true">
      <div style={{ width: `${fraction * 100}%` }} />
    </div>
  );
}

/** Whole seconds left, counted so that 0 only shows when the time is up. */
export function CountdownNumber({ deadline }: { deadline: Deadline }) {
  const seconds = Math.ceil(useRemaining(deadline) / 1000);
  // Keyed by the value, so a theme's animation replays on every tick.
  return (
    <span key={seconds} className={`countdown-number tick${seconds <= URGENT_SECONDS ? " urgent" : ""}`}>
      {seconds}
    </span>
  );
}
