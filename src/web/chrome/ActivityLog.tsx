import { useEffect, useState, type CSSProperties } from "react";
import { t, type Key, type Lang } from "../../i18n";
import { TIER_KEY } from "../skin/tooltip";
import { FEED_MS, feedOf, type Entry, type Logged } from "./journal";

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

/** Re-reads the clock when the newest line is due to leave, since no new frame announces that. */
function useFeed(log: readonly Logged[]): Logged[] {
  const [now, setNow] = useState(() => Date.now());
  const newest = log[0]?.at;
  useEffect(() => {
    setNow(Date.now());
    if (newest === undefined) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, newest + FEED_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [newest]);
  return feedOf(log, now);
}

export function ActivityFeed({ log, lang }: { log: readonly Logged[]; lang: Lang }) {
  const feed = useFeed(log);
  if (feed.length === 0) return null;
  return (
    <div className="activity-feed" aria-live="polite" style={{ "--feed-ms": `${FEED_MS}ms` } as CSSProperties}>
      {feed.map((l) => (
        <div key={l.id} className="activity-line overlay-card">
          {line(lang, l.entry)}
        </div>
      ))}
    </div>
  );
}

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

export function ActivityHistory({ log, lang, onClose }: { log: readonly Logged[]; lang: Lang; onClose: () => void }) {
  return (
    <div className="activity-log overlay-card" role="dialog" aria-label={t(lang, "activityTitle")}>
      <div className="activity-title">
        {t(lang, "activityTitle")}
        <button className="overlay-close" aria-label={t(lang, "closePanel")} onClick={onClose}>
          ×
        </button>
      </div>
      {log.length === 0 && <div className="activity-line">{t(lang, "noActivityYet")}</div>}
      {log.map((l) => (
        <div key={l.id} className="activity-line">
          <time>{clock(l.at)}</time> {line(lang, l.entry)}
        </div>
      ))}
    </div>
  );
}
