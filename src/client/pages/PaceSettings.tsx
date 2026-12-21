import { ADVANCE_SECONDS } from "../../shared/protocol";
import type { StartChoices } from "../gameSettings";
import { texts } from "../texts";
import { SettingRow, onOff } from "./SettingRow";

interface PaceSettingsProps {
  choices: StartChoices;
  onChange(choices: StartChoices): void;
}

/** The box of settings about how competitive the game is and how it moves along. */
export function PaceSettings({ choices, onChange }: PaceSettingsProps) {
  return (
    <div className="card settings-box">
      <strong className="box-title">{texts.start.pace}</strong>
      <SettingRow
        name="speed"
        title={texts.start.speed}
        hint={texts.start.speedHint}
        options={onOff}
        chosen={choices.speedCounts}
        onChoose={(speedCounts) => onChange({ ...choices, speedCounts })}
      />
      <SettingRow
        name="scoreboard"
        title={texts.start.scoreboard}
        hint={texts.start.scoreboardHint}
        options={onOff}
        chosen={choices.showScoreboard}
        onChoose={(showScoreboard) => onChange({ ...choices, showScoreboard })}
      />
      <SettingRow
        name="advance"
        title={texts.start.advance}
        hint={texts.start.advanceHint}
        options={[
          { value: null, id: "off", label: texts.start.off },
          ...ADVANCE_SECONDS.map((seconds) => ({ value: seconds, id: String(seconds), label: texts.start.seconds(seconds) })),
        ]}
        chosen={choices.advanceSeconds}
        onChoose={(advanceSeconds) => onChange({ ...choices, advanceSeconds })}
      />
    </div>
  );
}
