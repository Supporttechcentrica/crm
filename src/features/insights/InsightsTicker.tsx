import { Fragment } from "react";
import { buildReadout } from "./insightRules";
import { formatPercent, type InsightsModel } from "./insightsModel";

const arrows = { up: "▲", down: "▼", flat: "■" } as const;

/**
 * A scrolling strip of the same measured movements the readout already shows.
 * Decorative duplicate, so it is hidden from assistive technology.
 */
export function InsightsTicker({ model }: { model: InsightsModel }) {
  const { drivers } = buildReadout(model);
  if (drivers.length === 0) return null;

  const items = drivers.map((driver) => {
    const sign =
      driver.direction === "down" ? "−" : driver.direction === "up" ? "+" : "";
    return (
      <span className="ins-ticker-item" key={driver.key}>
        <span className="ins-ticker-label">{driver.label}</span>
        <span className={`ins-ticker-delta ins-tone--${driver.tone}`}>
          {arrows[driver.direction]}{" "}
          {driver.direction === "flat"
            ? "0.0%"
            : `${sign}${formatPercent(driver.pct)}`}
        </span>
        <span className="ins-ticker-value">{driver.currentText}</span>
      </span>
    );
  });

  const half = (name: string) => (
    <div className="ins-ticker-half" key={name}>
      {[0, 1, 2].map((copy) => (
        <Fragment key={copy}>{items}</Fragment>
      ))}
    </div>
  );

  return (
    <div className="ins-ticker" aria-hidden="true">
      <div className="ins-ticker-track">
        {half("a")}
        {half("b")}
      </div>
    </div>
  );
}
