import { t, type Key, type Lang } from "../../i18n";
import { TIER_KEY } from "../skin/tooltip";
import type { Entry } from "./journal";

const ARRIVED: Record<string, Key> = { square: "logArrivedSquare", outskirts: "logArrivedOutskirts", workshop: "logArrivedWorkshop" };
const MOVED: Record<string, Key> = { square: "logMovedSquare", outskirts: "logMovedOutskirts", workshop: "logMovedWorkshop" };
const STATE: Record<"waiting" | "resumed" | "stalled" | "left", Key> = {
  waiting: "logWaiting",
  resumed: "logResumed",
  stalled: "logStalled",
  left: "logLeft",
};

export function line(lang: Lang, entry: Entry): string {
  switch (entry.kind) {
    case "opened":
      return t(lang, "logOpened", { count: entry.count });
    case "arrived":
    case "moved":
      return t(lang, (entry.kind === "arrived" ? ARRIVED : MOVED)[entry.place]!, { who: entry.who, workshop: entry.workshop ?? "" });
    case "levelled":
      return t(lang, "logLevelled", { workshop: entry.workshop, tier: t(lang, TIER_KEY[entry.tier]) });
    default:
      return t(lang, STATE[entry.kind], { who: entry.who });
  }
}

export function ActivityLog({ entries, lang }: { entries: readonly Entry[]; lang: Lang }) {
  if (entries.length === 0) return null;
  return (
    <div className="activity-log overlay-card" aria-live="polite">
      <div className="activity-title">{t(lang, "activityTitle")}</div>
      {entries.map((entry, i) => (
        <div key={i} className="activity-line">
          · {line(lang, entry)}
        </div>
      ))}
    </div>
  );
}
