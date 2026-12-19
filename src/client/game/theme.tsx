import type { CSSProperties, ReactNode } from "react";
import { DEFAULT_THEME, type ThemeId, isThemeId } from "../../shared/themes";

/**
 * How theming works: the root of a game screen carries `data-theme`, and each
 * theme is one stylesheet in ../themes scoped to that attribute. The markup is
 * the same for all themes. It offers a few hooks that a theme may style or
 * ignore: the backdrop layers, the waiting indicator, the result burst, and an
 * `--i` index on list items for staggered animations.
 */
export function GameRoot({ theme, kind, children }: { theme: ThemeId; kind: "host" | "play"; children: ReactNode }) {
  return (
    <div className={`game ${kind}`} data-theme={theme}>
      <div className="backdrop" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      {children}
    </div>
  );
}

/** Position of an item in its list, for themes that animate items one after another. */
export const stagger = (index: number) => ({ "--i": index }) as CSSProperties;

/** Shown while there is nothing to do but wait. */
export function Waiting() {
  return (
    <div className="waiting" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  );
}

const STORAGE_KEY = "kohaat:theme";

/** The theme this host chose last, used for the next game they start. */
export const preferredTheme = {
  get(): ThemeId {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return isThemeId(stored) ? stored : DEFAULT_THEME;
    } catch {
      return DEFAULT_THEME;
    }
  },
  set(theme: ThemeId) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage is unavailable; the choice still applies to this game.
    }
  },
};
