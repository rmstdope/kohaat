import type { GameSettings } from "../shared/protocol";
import { DEFAULT_THEME, isThemeId } from "../shared/themes";

const THEME_KEY = "kohaat:theme";
const SHUFFLE_KEY = "kohaat:shuffle";

/** The settings of the last game opened in this browser, filled in for the next one. */
export const lastGameSettings = {
  get(): GameSettings {
    try {
      const theme = localStorage.getItem(THEME_KEY);
      return {
        theme: isThemeId(theme) ? theme : DEFAULT_THEME,
        shuffleAnswers: localStorage.getItem(SHUFFLE_KEY) === "on",
      };
    } catch {
      return { theme: DEFAULT_THEME, shuffleAnswers: false };
    }
  },
  set({ theme, shuffleAnswers }: GameSettings) {
    try {
      localStorage.setItem(THEME_KEY, theme);
      localStorage.setItem(SHUFFLE_KEY, shuffleAnswers ? "on" : "off");
    } catch {
      // Storage is unavailable; the choices still apply to this game.
    }
  },
};
