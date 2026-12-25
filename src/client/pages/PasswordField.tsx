import { useId, useState, type Ref } from "react";
import { texts } from "../texts";

interface PasswordFieldProps {
  value: string;
  autoComplete: "current-password" | "new-password";
  /** "Lösenord" unless said otherwise. */
  label?: string;
  /** "password" unless said otherwise. */
  name?: string;
  /** Where the keyboard focus is sent to, as `data-focus`. */
  focusKey?: string;
  autoFocus?: boolean;
  hint?: string;
  problem?: string;
  inputRef?: Ref<HTMLInputElement>;
  onChange(value: string): void;
}

/** A password, hidden until "Visa" is pressed. */
export function PasswordField({ value, autoComplete, label, name, focusKey, autoFocus, hint, problem, inputRef, onChange }: PasswordFieldProps) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label ?? texts.email.password}</label>
      <div className="password">
        <input
          id={id}
          ref={inputRef}
          name={name ?? "password"}
          data-focus={focusKey}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          autoCapitalize="none"
          spellCheck={false}
          value={value}
          aria-invalid={problem ? true : undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" className="linkish" onClick={() => setShown(!shown)}>
          {shown ? texts.email.hide : texts.email.show}
        </button>
      </div>
      {hint && (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      <div className="row-status" role="alert">
        {problem && <p className="problem">{problem}</p>}
      </div>
    </div>
  );
}
