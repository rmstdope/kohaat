import type { CSSProperties, ReactNode } from "react";
import type { ThemeId } from "../../shared/themes";
import { texts } from "../texts";
import { ANSWER_LETTERS } from "./answers";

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

/** A small picture of a question in a theme; each theme stylesheet colours its own. */
export function ThemePicture({ theme }: { theme: ThemeId }) {
  return (
    <span className="theme-picture" data-theme={theme} aria-hidden="true">
      <span className="picture-question">{texts.start.pictureQuestion}</span>
      <span className="picture-answers">
        {texts.start.pictureAnswers.map((answer, index) => (
          <span key={answer} className={`picture-answer answer-${index}`}>
            <b>{ANSWER_LETTERS[index]}</b>
            <span className="picture-text">{answer}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
