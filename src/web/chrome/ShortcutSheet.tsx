import { t, type Lang } from "../../i18n";
import { SHORTCUTS } from "./shortcuts";

export function ShortcutSheet({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="shortcut-sheet overlay-card" role="dialog" aria-label={t(lang, "shortcutsTitle")} onClick={(event) => event.stopPropagation()}>
        <div className="activity-title">
          {t(lang, "shortcutsTitle")}
          <button className="overlay-close" aria-label={t(lang, "closePanel")} onClick={onClose}>
            ×
          </button>
        </div>
        <dl>
          {SHORTCUTS.map((row) => (
            <div key={row.action}>
              <dt>
                <kbd>{row.shown}</kbd>
              </dt>
              <dd>{t(lang, row.label)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
