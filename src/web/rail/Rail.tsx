import type { ReactNode } from "react";
import { t, type Lang } from "../../i18n";
import type { useRailWidth } from "./useRailWidth";
import { RAIL_MIN } from "./width";

interface Props {
  rail: ReturnType<typeof useRailWidth>;
  lang: Lang;
  children: ReactNode;
}

/** Sized by the stage's `--rail-width`. */
export function Rail({ rail, lang, children }: Props) {
  return (
    <aside className="rail">
      <div
        className="rail-grip"
        role="separator"
        aria-orientation="vertical"
        aria-label={t(lang, "railResize")}
        aria-valuenow={rail.width}
        aria-valuemin={RAIL_MIN}
        aria-valuemax={rail.max}
        tabIndex={0}
        {...rail.grip}
      />
      {children}
    </aside>
  );
}
