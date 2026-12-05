import { Link } from "react-router-dom";
import { can, type Permission } from "../../shared/permissions";
import {
  formatDate,
  formatPercent,
  formatRange,
  type InsightsModel,
} from "./insightsModel";
import { buildReadout, type Driver } from "./insightRules";
import { CountUp, useHeroNumbersReady } from "./useInsightsMotion";

const modeLabel = {
  comparative: "Compared with previous period",
  snapshot: "Current period only",
  insufficient: "Insufficient data",
} as const;

function DivergingBars({ drivers }: { drivers: Driver[] }) {
  const scale = Math.max(10, ...drivers.map((d) => Math.abs(d.pct)));
  const heroNumbersReady = useHeroNumbersReady();
  return (
    <ul className="ins-diverge" aria-label="Change versus previous period">
      {drivers.map((driver) => {
        const width = (Math.min(Math.abs(driver.pct), scale) / scale) * 50;
        const sign =
          driver.direction === "down"
            ? "−"
            : driver.direction === "up"
              ? "+"
              : "";
        return (
          <li key={driver.key}>
            <span className="ins-diverge-label">{driver.label}</span>
            <span className="ins-diverge-track" aria-hidden="true">
              <span className="ins-diverge-axis" />
              <span
                className={`ins-diverge-bar ins-diverge-bar--${driver.tone}`}
                style={
                  driver.pct >= 0
                    ? {
                        left: "50%",
                        width: "50%",
                        transform: `scaleX(${width / 50})`,
                        transformOrigin: "left center",
                      }
                    : {
                        left: "0%",
                        width: "50%",
                        transform: `scaleX(${width / 50})`,
                        transformOrigin: "right center",
                      }
                }
              />
            </span>
            <strong className={`ins-diverge-value ins-tone--${driver.tone}`}>
              <CountUp
                value={Math.abs(driver.pct)}
                prefix={sign}
                suffix="%"
                digits={1}
                active={heroNumbersReady}
              />
            </strong>
            <span className="sr-only">
              {`${driver.label} ${driver.direction === "up" ? "increased" : driver.direction === "down" ? "decreased" : "was unchanged"}, ${driver.tone === "good" ? "a favourable" : driver.tone === "bad" ? "an unfavourable" : "a neutral"} movement.`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function ExecutiveReadout({
  model,
  permissions,
}: {
  model: InsightsModel;
  permissions: Permission[];
}) {
  const readout = buildReadout(model);
  const top = readout.drivers.slice(0, 3);
  const { context } = model;
  const whileIndex = readout.headline.indexOf(", while ");
  const headlineLines =
    whileIndex < 0
      ? [readout.headline]
      : [
          readout.headline.slice(0, whileIndex + 1),
          readout.headline.slice(whileIndex + 2),
        ];

  return (
    <section className="ins-readout" aria-labelledby="ins-readout-title">
      <div className="ins-readout-main">
        <span className={`ins-mode ins-mode--${readout.mode}`}>
          {modeLabel[readout.mode]}
        </span>
        <h2
          id="ins-readout-title"
          className="ins-readout-headline"
          aria-label={readout.headline}
        >
          {headlineLines.map((line, index) => (
            <span className="ins-headline-line" aria-hidden="true" key={index}>
              <span data-ins-hero-line>{line}</span>
            </span>
          ))}
        </h2>
        {readout.supporting ? (
          <p className="ins-readout-supporting">{readout.supporting}</p>
        ) : null}

        {top.length > 0 ? (
          <ol className="ins-evidence">
            {top.map((driver) => (
              <li key={driver.key} data-ins-hero-evidence>
                <span className="ins-evidence-metric">
                  {driver.label}
                  <em>
                    {driver.kind === "flow" ? "Period flow" : "As-of balance"}
                  </em>
                </span>
                <span className="ins-evidence-values">
                  {driver.currentText} <span>from {driver.previousText}</span>
                </span>
                {driver.to &&
                driver.permission &&
                can(driver.permission, permissions) ? (
                  <Link className="ins-link" to={driver.to}>
                    View records
                  </Link>
                ) : null}
              </li>
            ))}
          </ol>
        ) : null}

        {readout.notes.length > 0 ? (
          <details className="ins-notes">
            <summary>
              {readout.mode === "insufficient"
                ? "Why there is no summary"
                : "What could not be compared"}
            </summary>
            <ul>
              {readout.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      <aside className="ins-readout-side" aria-label="Movement summary">
        {readout.drivers.length > 0 ? (
          <DivergingBars drivers={readout.drivers} />
        ) : (
          <dl className="ins-snapshot">
            <div>
              <dt>Billed sales</dt>
              <dd>
                {model.billedSales.state === "ok" ? "Posted" : "Unavailable"}
              </dd>
            </div>
            <div>
              <dt>Collections</dt>
              <dd>
                {model.collections.state === "ok" ? "Posted" : "Unavailable"}
              </dd>
            </div>
            <div>
              <dt>Overdue share</dt>
              <dd>
                {model.overdueShare
                  ? formatPercent(model.overdueShare.share * 100)
                  : "Unavailable"}
              </dd>
            </div>
          </dl>
        )}
        <p className="ins-readout-source">
          Source: dashboard summary for {formatRange(context.from, context.to)}
          {context.comparisonFrom
            ? `, compared with ${formatRange(context.comparisonFrom, context.comparisonTo)}`
            : ""}
          . Balances as of {formatDate(context.asOf)}. Rules are deterministic;
          no causes are inferred.
        </p>
      </aside>
    </section>
  );
}
