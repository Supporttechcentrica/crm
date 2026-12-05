import type { ReactNode } from "react";
import { formatIndianCompact } from "../../shared/lib/money";
import {
  formatDate,
  formatPercent,
  unavailableReason,
  type DeltaResult,
  type Polarity,
} from "./insightsModel";
import { toneOf } from "./insightRules";

export type PanelKind = "flow" | "balance" | "estimate" | "derived";

const kindLabel: Record<PanelKind, string> = {
  flow: "Period flow",
  balance: "As-of balance",
  estimate: "Estimate",
  derived: "Derived",
};

const kindHint: Record<PanelKind, string> = {
  flow: "Total over the selected period.",
  balance: "Position at the as-of date, regardless of the selected period.",
  estimate: "Indicative only. Not a filed or final figure.",
  derived:
    "Calculated on this page from the values shown. Not an approved finance metric.",
};

export function KindTag({ kind, asOf }: { kind: PanelKind; asOf?: string }) {
  return (
    <span className={`ins-tag ins-tag--${kind}`} title={kindHint[kind]}>
      {kindLabel[kind]}
      {kind === "balance" && asOf ? ` on ${formatDate(asOf)}` : ""}
    </span>
  );
}

export function Panel({
  id,
  title,
  kind,
  asOf,
  span = 12,
  lead,
  children,
}: {
  id: string;
  title: string;
  kind?: PanelKind;
  asOf?: string;
  span?: 4 | 5 | 7 | 8 | 12;
  lead?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`ins-panel ins-span-${span}`} aria-labelledby={id}>
      <header className="ins-panel-head">
        <div>
          <h3 id={id}>{title}</h3>
          {lead ? <p className="ins-panel-lead">{lead}</p> : null}
        </div>
        {kind ? <KindTag kind={kind} asOf={asOf} /> : null}
      </header>
      {children}
    </section>
  );
}

export function SectionTitle({
  id,
  title,
  description,
}: {
  id: string;
  title: string;
  description: string;
}) {
  return (
    <div className="ins-section-head">
      <h2 id={id}>{title}</h2>
      <p>{description}</p>
    </div>
  );
}

export function UnavailableNote({
  reason,
  title,
}: {
  reason?: string;
  title?: string;
}) {
  return (
    <div className="ins-unavailable" role="status">
      {title ? <strong>{title}</strong> : null}
      <span>{unavailableReason(reason)}</span>
    </div>
  );
}

const arrows = { up: "▲", down: "▼", flat: "■" } as const;

export function DeltaBadge({
  result,
  polarity,
  count = false,
}: {
  result: DeltaResult;
  polarity: Polarity;
  count?: boolean;
}) {
  if (result.status === "unavailable") {
    return (
      <span className="ins-delta ins-delta--none" title={result.note}>
        No comparison
      </span>
    );
  }
  if (result.status === "unreadable") {
    return (
      <span
        className="ins-delta ins-delta--none"
        title="The API returned a comparison, but its fields were not recognised."
      >
        Comparison unreadable
      </span>
    );
  }
  const { delta } = result;
  const tone = toneOf(delta.direction, polarity);
  const sign =
    delta.direction === "down" ? "−" : delta.direction === "up" ? "+" : "";
  const absolute = count
    ? String(Math.abs(delta.change))
    : formatIndianCompact(Math.abs(delta.change));
  const text =
    delta.direction === "flat"
      ? "No change"
      : delta.pct !== undefined
        ? `${sign}${formatPercent(delta.pct)}`
        : `${sign}${absolute}`;
  const words =
    delta.direction === "flat"
      ? "No change"
      : `${delta.direction === "up" ? "Increase" : "Decrease"} of ${absolute}${delta.pct !== undefined ? `, ${formatPercent(delta.pct)}` : ""}`;
  return (
    <span
      className={`ins-delta ins-delta--${tone}`}
      title={delta.pctNote ?? undefined}
    >
      <span aria-hidden="true">{arrows[delta.direction]}</span>
      <span>{text}</span>
      <span className="sr-only">{`${words} versus the previous period.`}</span>
    </span>
  );
}

export function SkeletonBlock({ lines = 3 }: { lines?: number }) {
  return (
    <div className="ins-skeleton" aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <span className="loading-skeleton" key={index} />
      ))}
    </div>
  );
}
