import { useLayoutEffect, useRef } from "react";
import type { ContextTrack } from "../../model/contextbar";
import { NEEDS_YOU } from "../skin/plates";
import { placeTip, type Tip } from "../skin/tooltip";

function Cells({ track }: { track: ContextTrack }) {
  return (
    <span className="ht-cells" aria-hidden="true">
      {Array.from({ length: track.cells }, (_, i) => {
        const over = i >= track.thresholdCell;
        const filled = over ? i - track.thresholdCell < track.overFilled : i < track.beforeFilled;
        return (
          <span
            key={i}
            className={i === track.thresholdCell ? "ht-cell ht-mark" : "ht-cell"}
            style={filled ? { background: over ? NEEDS_YOU : "#6fb46f" } : undefined}
          />
        );
      })}
    </span>
  );
}

/** Its own size decides where it fits, so it is measured and placed before the browser paints it. */
export function HoverTip({ tip, at, view }: { tip: Tip; at: { x: number; y: number }; view: { width: number; height: number } }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { x, y } = placeTip(at, { width: el.offsetWidth, height: el.offsetHeight }, view);
    el.style.transform = `translate(${x}px, ${y}px)`;
  });
  return (
    <div ref={ref} className="hover-tip" role="tooltip">
      <div className="ht-title">
        {tip.swatch && <span className="ht-swatch" style={{ background: tip.swatch }} />}
        {tip.title}
      </div>
      {tip.lines.map((line, i) => (
        <small key={i}>
          {line.color && (
            <span className="ht-dot" style={{ color: line.color }}>
              ●{" "}
            </span>
          )}
          {line.text}
        </small>
      ))}
      {tip.bar && (
        <small className="ht-context">
          <Cells track={tip.bar.track} />
          {tip.bar.label}
        </small>
      )}
      {tip.hint && (
        <small>
          <i>{tip.hint}</i>
        </small>
      )}
    </div>
  );
}
