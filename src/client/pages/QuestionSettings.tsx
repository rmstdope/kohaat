import { READING_SECONDS } from "../../shared/protocol";
import { TIME_LIMITS_SECONDS } from "../../shared/quiz";
import { type StartChoices, chooseSome, questionChoice, stepNumber } from "../gameSettings";
import { texts } from "../texts";
import { SettingRow, onOff } from "./SettingRow";

interface QuestionSettingsProps {
  choices: StartChoices;
  quizLength: number;
  onChange(choices: StartChoices): void;
}

/** The box of settings about which questions are asked and how. */
export function QuestionSettings({ choices, quizLength, onChange }: QuestionSettingsProps) {
  const { some, number } = questionChoice(choices, quizLength);

  // A button at its end stays focusable, or the keyboard would lose its place.
  const step = (label: string, sign: string, by: -1 | 1) => {
    const next = stepNumber(choices, quizLength, by);
    return (
      <button type="button" className="step" aria-label={label} aria-disabled={!next} onClick={() => next && onChange(next)}>
        {sign}
      </button>
    );
  };

  return (
    <div className="card settings-box">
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
        onChoose={(someQuestions) => onChange(chooseSome(choices, quizLength, someQuestions))}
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
