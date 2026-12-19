/**
 * Visual themes of the game screens (the shared screen and the phones).
 * A theme is pure presentation: one stylesheet in src/client/themes plus an
 * entry here. The host picks it, and the server tells every screen.
 */
export const THEMES = ["classic", "neon"] as const;
export type ThemeId = (typeof THEMES)[number];
export const DEFAULT_THEME: ThemeId = "classic";

export const isThemeId = (value: unknown): value is ThemeId => THEMES.includes(value as ThemeId);
