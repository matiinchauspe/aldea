import { t, type Lang } from "../../i18n";
import type { Badge } from "../../model/plates";
import { stationsByUrgency } from "../../model/urgency";
import type { Workshop } from "../../model/village";
import { colorOf } from "../skin/buildings";

interface Props {
  stations: readonly Workshop[];
  marksOf(station: Workshop): Badge[];
  agentsAt(station: Workshop): number;
  lang: Lang;
  onSelect(station: Workshop): void;
  onClose(): void;
}

export function ForgePanel({ stations, marksOf, agentsAt, lang, onSelect, onClose }: Props) {
  const title = t(lang, "forge");
  const count = stations.length === 1 ? t(lang, "forgeStation") : t(lang, "forgeStations", { count: stations.length });
  return (
    <div className="workshop-panel" aria-label={title} role="region">
      <header className="wp-head">
        <div className="wp-title">
          <h2>{title}</h2>
        </div>
        <div className="wp-place">{count}</div>
        <button className="close-button" onClick={onClose} aria-label={t(lang, "closePanel")}>
          ✕
        </button>
      </header>
      <section className="wp-section">
        <h3>
          {t(lang, "forgeStationsHeading")}
          <span className="wp-count">{stations.length}</span>
        </h3>
        <p className="wp-empty fp-hint">{t(lang, "forgePick")}</p>
        <ul>
          {stationsByUrgency(stations, marksOf).map((station) => {
            const marks = marksOf(station);
            const agents = agentsAt(station);
            return (
              <li key={station.project}>
                <button className="wp-apprentice fp-station" data-marked={marks.length > 0} onClick={() => onSelect(station)}>
                  <span className="wp-swatch" style={{ background: colorOf(station) }} aria-hidden="true" />
                  <span className="wp-apprentice-name">
                    <b>{station.name}</b>
                    {agents > 0 && <small>{t(lang, "tribeOf", { count: agents })}</small>}
                  </span>
                  {marks.map((mark) => (
                    <span key={mark.tone} className={`fp-mark fp-mark-${mark.tone}`}>
                      {mark.text}
                    </span>
                  ))}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
