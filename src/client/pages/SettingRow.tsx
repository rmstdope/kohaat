import { type FocusEvent, type ReactNode, useEffect, useRef } from "react";
import { texts } from "../texts";

/**
 * Keyboard focus moves the whole row above the strip at the bottom of the window.
 * A click leaves the page where it is, so nothing moves under the pointer.
 */
function reveal(row: Element, focused: Element) {
  if (focused.matches(":focus-visible")) row.scrollIntoView({ block: "nearest" });
}

export function showFocused({ currentTarget, target }: FocusEvent<HTMLElement>) {
  reveal(currentTarget, target);
}

export interface Option<Value> {
  value: Value;
  /** The radio button's value in the page. */
  id: string;
  label: string;
  disabled?: boolean;
}

interface SettingRowProps<Value> {
  name: string;
  title: string;
  hint: string;
  options: Option<Value>[];
  chosen: Value;
  onChoose(value: Value): void;
  /** Puts the buttons beneath the explanation at every width. */
  beneath?: boolean;
  /** Further controls, beneath the buttons. */
  children?: ReactNode;
}

/** One setting: its name and explanation, and one button per choice. */
export function SettingRow<Value extends string | number | boolean | null>(props: SettingRowProps<Value>) {
  const { name, title, hint, options, chosen, onChoose, beneath, children } = props;
  const row = useRef<HTMLDivElement>(null);
  const extended = Boolean(children);

  // Choosing with the keyboard can make the focused row taller, after it was scrolled to.
  useEffect(() => {
    const focused = document.activeElement;
    if (focused && row.current?.contains(focused)) reveal(row.current, focused);
  }, [extended]);

  return (
    <div ref={row} className={`setting-row${beneath ? " beneath" : ""}`} onFocus={showFocused}>
      <div className="setting-text">
        <strong id={`${name}-title`}>{title}</strong>
        <span id={`${name}-hint`}>{hint}</span>
      </div>
      <div className="segments" role="radiogroup" aria-labelledby={`${name}-title`} aria-describedby={`${name}-hint`}>
        {options.map((option) => (
          <label key={option.id} className="segment">
            <input
              type="radio"
              name={name}
              value={option.id}
              checked={chosen === option.value}
              disabled={option.disabled}
              onChange={() => onChoose(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
      {children}
    </div>
  );
}

export const onOff: Option<boolean>[] = [
  { value: true, id: "on", label: texts.start.on },
  { value: false, id: "off", label: texts.start.off },
];
