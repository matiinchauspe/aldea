import { t, type Lang } from "../../i18n";
import { timeOfHour } from "../skin/daylight";
import { SCRUB } from "../skin/devhour";

interface Props {
  hour: number;
  forced: boolean;
  lang: Lang;
  onSet(hour: number): void;
  onLive(): void;
}

export function ScrubBar({ hour, forced, lang, onSet, onLive }: Props) {
  return (
    <div className="scrub overlay-card">
      <span className="dev-tag">{t(lang, "devTag")}</span>
      <span>{t(lang, "devTime")}</span>
      <input
        type="range"
        min={SCRUB.min}
        max={SCRUB.max}
        step={SCRUB.step}
        value={hour}
        aria-label={t(lang, "devTime")}
        onChange={(event) => onSet(Number(event.target.value))}
      />
      <b>{timeOfHour(hour)}</b>
      <button className="tool-button" disabled={!forced} onClick={onLive}>
        {t(lang, "devLive")}
      </button>
    </div>
  );
}
