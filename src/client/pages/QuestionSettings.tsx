import type { FocusEvent, ReactNode } from "react";
import { READING_SECONDS } from "../../shared/protocol";
import { TIME_LIMITS_SECONDS } from "../../shared/quiz";
import { type StartChoices, questionChoice } from "../gameSettings";
import { texts } from "../texts";

/**
 * Keyboard focus moves the whole row above the strip at the bottom of the window.
 * A click leaves the page where it is, so nothing moves under the pointer.
 */
export function showFocused({ currentTarget, target }: FocusEvent<HTMLElement>) {
  if (target.matches(":focus-visible")) currentTarget.scrollIntoView({ block: "nearest" });
}

interface Option<Value> {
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
function SettingRow<Value extends string | number | boolean | null>(props: SettingRowProps<Value>) {
  const { name, title, hint, options, chosen, onChoose, beneath, children } = props;
  return (
    <div className={`setting-row${beneath ? " beneath" : ""}`} onFocus={showFocused}>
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

const onOff: Option<boolean>[] = [
  { value: true, id: "on", label: texts.start.on },
  { value: false, id: "off", label: texts.start.off },
];

interface QuestionSettingsProps {
  choices: StartChoices;
  quizLength: number;
  onChange(choices: StartChoices): void;
}

/** The box of settings about which questions are asked and how. */
export function QuestionSettings({ choices, quizLength, onChange }: QuestionSettingsProps) {
  const { some, number } = questionChoice(choices, quizLength);
  const most = quizLength - 1;

  // A button at its end stays focusable, or the keyboard would lose its place.
  const step = (label: string, sign: string, by: number) => {
    const next = number + by;
    const unavailable = next < 1 || next > most;
    return (
      <button
        type="button"
        className="step"
        aria-label={label}
        aria-disabled={unavailable}
        onClick={() => {
          if (!unavailable) onChange({ ...choices, someQuestions: true, questionNumber: next });
        }}
      >
        {sign}
      </button>
    );
  };

  return (
    <div className="card question-settings">
      <strong className="box-title">{texts.start.questions}</strong>
      <SettingRow
        name="shuffle-questions"
        title={texts.start.shuffleQuestions}
        hint={texts.start.shuffleQuestionsHint}
        options={onOff}
        chosen={choices.shuffleQuestions}
        onChoose={(shuffleQuestions) => onChange({ ...choices, shuffleQuestions })}
      />
      <SettingRow
        name="shuffle"
        title={texts.start.shuffle}
        hint={texts.start.shuffleHint}
        options={onOff}
        chosen={choices.shuffleAnswers}
        onChoose={(shuffleAnswers) => onChange({ ...choices, shuffleAnswers })}
      />
      <SettingRow
        name="question-number"
        title={texts.start.amount}
        hint={texts.start.amountHint}
        options={[
          { value: false, id: "all", label: texts.start.all },
          { value: true, id: "some", label: texts.start.some, disabled: quizLength < 2 },
        ]}
        chosen={some}
        onChoose={(someQuestions) =>
          onChange({ ...choices, someQuestions, questionNumber: someQuestions ? number : choices.questionNumber })
        }
      >
        {some && (
          <div className="stepper">
            {step(texts.start.fewer, "−", -1)}
            <output>{number}</output>
            {step(texts.start.more, "+", 1)}
            <span className="muted">{texts.start.ofQuestions(quizLength)}</span>
          </div>
        )}
      </SettingRow>
      <SettingRow
        name="answer-time"
        title={texts.start.answerTime}
        hint={texts.start.answerTimeHint}
        options={[
          { value: null, id: "quiz", label: texts.start.asInQuiz },
          ...TIME_LIMITS_SECONDS.map((seconds) => ({ value: seconds, id: String(seconds), label: texts.start.seconds(seconds) })),
        ]}
        chosen={choices.answerSeconds}
        onChoose={(answerSeconds) => onChange({ ...choices, answerSeconds })}
        beneath
      />
      <SettingRow
        name="reading-time"
        title={texts.start.readingTime}
        hint={texts.start.readingTimeHint}
        options={READING_SECONDS.map((seconds) => ({ value: seconds, id: String(seconds), label: texts.start.seconds(seconds) }))}
        chosen={choices.readingSeconds}
        onChoose={(readingSeconds) => onChange({ ...choices, readingSeconds })}
      />
    </div>
  );
}
