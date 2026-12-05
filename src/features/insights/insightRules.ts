/**
 * Deterministic readout and insight rules.
 *
 * No AI narrative, no forecasts, no causal claims. Every sentence is built from
 * a measured value, its comparison window and a transparent threshold.
 * Thresholds are DRAFT until Finance approves them: change them here only.
 */
import type { Permission } from "../../shared/permissions";
import { formatIndianCompact } from "../../shared/lib/money";
import {
  formatPercent,
  unavailableReason,
  type Direction,
  type InsightsModel,
  type Movement,
  type Polarity,
} from "./insightsModel";

export const INSIGHT_RULES_VERSION = "draft-1";
export const INSIGHT_THRESHOLDS_APPROVED = false;
export const INSIGHT_THRESHOLDS = {
  /** Flag a flow/balance moving by at least this percentage. */
  movementPct: 10,
  /** Flag when this share of receivables is overdue. */
  overdueSharePct: 25,
  /** Flag when this share of receivables is older than 90 days. */
  over90SharePct: 15,
  /** Flag when the largest listed customer holds this share of receivables. */
  topCustomerSharePct: 30,
} as const;

export type Tone = "good" | "bad" | "neutral";

export function toneOf(direction: Direction, polarity: Polarity): Tone {
  if (direction === "flat" || polarity === "neutral") return "neutral";
  const improving =
    (direction === "up" && polarity === "higher-better") ||
    (direction === "down" && polarity === "lower-better");
  return improving ? "good" : "bad";
}

/* ------------------------------------------------------------------ */
/* Executive readout                                                   */
/* ------------------------------------------------------------------ */

export type Driver = {
  key: string;
  label: string;
  pct: number;
  direction: Direction;
  tone: Tone;
  kind: "flow" | "balance";
  currentText: string;
  previousText: string;
  to?: string;
  permission?: Permission;
};

export type Readout = {
  mode: "comparative" | "snapshot" | "insufficient";
  headline: string;
  supporting?: string;
  drivers: Driver[];
  notes: string[];
};

type DriverSpec = {
  key: string;
  label: string;
  movement: Movement;
  polarity: Polarity;
  kind: "flow" | "balance";
  to?: string;
  permission?: Permission;
};

function driverSpecs(model: InsightsModel): DriverSpec[] {
  return [
    {
      key: "billed-sales",
      label: "Billed sales",
      movement: model.billedSales,
      polarity: "higher-better",
      kind: "flow",
      to: "/invoices",
      permission: "sales.view",
    },
    {
      key: "collections",
      label: "Collections",
      movement: model.collections,
      polarity: "higher-better",
      kind: "flow",
      to: "/money/receipts",
      permission: "payment.view",
    },
    {
      key: "overdue",
      label: "Overdue receivables",
      movement: model.overdue,
      polarity: "lower-better",
      kind: "balance",
      to: "/invoices",
      permission: "sales.view",
    },
    {
      key: "receivables",
      label: "Receivables",
      movement: model.receivables,
      polarity: "neutral",
      kind: "balance",
      to: "/invoices",
      permission: "sales.view",
    },
  ];
}

const compact = (value: number) => formatIndianCompact(value);

export function buildReadout(model: InsightsModel): Readout {
  const specs = driverSpecs(model);
  const drivers: Driver[] = [];
  const notes: string[] = [];

  for (const spec of specs) {
    const { movement } = spec;
    if (movement.state !== "ok") {
      notes.push(`${spec.label}: ${unavailableReason(movement.reason)}`);
      continue;
    }
    const result = movement.delta;
    if (result.status === "ok" && result.delta.pct !== undefined) {
      drivers.push({
        key: spec.key,
        label: spec.label,
        pct: result.delta.pct,
        direction: result.delta.direction,
        tone: toneOf(result.delta.direction, spec.polarity),
        kind: spec.kind,
        currentText: compact(result.delta.current),
        previousText: compact(result.delta.previous),
        to: spec.to,
        permission: spec.permission,
      });
    } else if (result.status === "ok") {
      notes.push(
        `${spec.label}: ${result.delta.pctNote ?? "A percentage change is unavailable."}`,
      );
    } else if (result.status === "unavailable") {
      notes.push(`${spec.label}: ${result.note}`);
    } else {
      notes.push(
        `${spec.label}: a comparison was returned but could not be read.`,
      );
    }
  }

  const supporting = model.overdueShare
    ? `${formatPercent(model.overdueShare.share * 100)} of receivables (${compact(model.overdueShare.overdue)} of ${compact(model.overdueShare.receivables)}) are overdue as of the report date.`
    : undefined;

  const ranked = [...drivers].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  const verb = (d: Driver) =>
    d.direction === "down"
      ? "fell"
      : d.direction === "up"
        ? "rose"
        : "held steady";

  if (ranked.length > 0) {
    const flows = ranked.filter((d) => d.kind === "flow");
    const lead = flows[0] ?? ranked[0];
    const second = flows[1] ?? ranked.find((d) => d !== lead);
    const clause = (d: Driver) =>
      d.direction === "flat"
        ? `${d.label.toLowerCase()} was unchanged`
        : `${d.label.toLowerCase()} ${verb(d)} ${formatPercent(d.pct)}`;
    const headline =
      `${lead.label} ${lead.direction === "flat" ? "was unchanged" : `${verb(lead)} ${formatPercent(lead.pct)}`} against the previous period` +
      (second ? `, while ${clause(second)}.` : ".");
    return {
      mode: "comparative",
      headline,
      supporting,
      drivers: ranked,
      notes,
    };
  }

  const sales =
    model.billedSales.state === "ok" ? model.billedSales.value : undefined;
  const collected =
    model.collections.state === "ok" ? model.collections.value : undefined;
  if (sales !== undefined || collected !== undefined) {
    const parts = [
      sales !== undefined ? `${compact(sales)} billed` : undefined,
      collected !== undefined ? `${compact(collected)} collected` : undefined,
    ].filter(Boolean);
    return {
      mode: "snapshot",
      headline: `${parts.join(" and ")} in this period. A previous-period comparison is not available yet.`,
      supporting,
      drivers: [],
      notes,
    };
  }

  return {
    mode: "insufficient",
    headline: "There is not enough data to summarise this period.",
    supporting,
    drivers: [],
    notes,
  };
}

/* ------------------------------------------------------------------ */
/* Insight feed                                                        */
/* ------------------------------------------------------------------ */

export type Severity = "high" | "medium" | "info";

export type Insight = {
  id: string;
  severity: Severity;
  finding: string;
  why: string;
  evidence: string;
  action?: { label: string; to: string; permission: Permission };
};

export type SkippedRule = { id: string; label: string; reason: string };

export type InsightResult = { insights: Insight[]; skipped: SkippedRule[] };

const severityRank: Record<Severity, number> = { high: 0, medium: 1, info: 2 };

export function evaluateInsights(model: InsightsModel): InsightResult {
  const insights: Insight[] = [];
  const skipped: SkippedRule[] = [];
  const t = INSIGHT_THRESHOLDS;
  const window = model.context.comparisonFrom
    ? `${model.context.from} to ${model.context.to} against ${model.context.comparisonFrom} to ${model.context.comparisonTo}`
    : `${model.context.from} to ${model.context.to} against the previous equal-length period`;

  // Movement rules
  const movementRules: Array<{
    id: string;
    label: string;
    movement: Movement;
    bad: Direction;
    metric: string;
    why: string;
    action: Insight["action"];
  }> = [
    {
      id: "billed-sales-drop",
      label: "Billed sales movement",
      movement: model.billedSales,
      bad: "down",
      metric: "Billed sales",
      why: "Billed sales were lower in this period. This comparison does not identify a cause or predict future receipts.",
      action: {
        label: "Review invoices",
        to: "/invoices",
        permission: "sales.view",
      },
    },
    {
      id: "collections-drop",
      label: "Collections movement",
      movement: model.collections,
      bad: "down",
      metric: "Collections",
      why: "Receipts posted in this period were lower. This comparison does not identify a cause or predict future cash flow.",
      action: {
        label: "Review receipts",
        to: "/money/receipts",
        permission: "payment.view",
      },
    },
    {
      id: "overdue-rise",
      label: "Overdue receivables movement",
      movement: model.overdue,
      bad: "up",
      metric: "Overdue receivables",
      why: "The overdue balance increased compared with the previous period and may warrant invoice-level review.",
      action: {
        label: "Review overdue invoices",
        to: "/invoices",
        permission: "sales.view",
      },
    },
  ];

  for (const rule of movementRules) {
    if (rule.movement.state !== "ok") {
      skipped.push({
        id: rule.id,
        label: rule.label,
        reason: unavailableReason(rule.movement.reason),
      });
      continue;
    }
    const result = rule.movement.delta;
    if (result.status !== "ok" || result.delta.pct === undefined) {
      skipped.push({
        id: rule.id,
        label: rule.label,
        reason:
          result.status === "ok"
            ? (result.delta.pctNote ?? "A percentage change is unavailable.")
            : result.status === "unavailable"
              ? result.note
              : "The comparison could not be read.",
      });
      continue;
    }
    const { delta } = result;
    if (
      delta.direction === rule.bad &&
      Math.abs(delta.pct ?? 0) >= t.movementPct
    ) {
      insights.push({
        id: rule.id,
        severity:
          Math.abs(delta.pct ?? 0) >= t.movementPct * 2 ? "high" : "medium",
        finding: `${rule.metric} ${delta.direction === "down" ? "fell" : "rose"} ${formatPercent(delta.pct ?? 0)}, from ${compact(delta.previous)} to ${compact(delta.current)}.`,
        why: rule.why,
        evidence: `${rule.metric}, ${window}. Threshold: ${t.movementPct}% (draft).`,
        action: rule.action,
      });
    }
  }

  // Balance-quality rules
  if (!model.overdueShare) {
    skipped.push({
      id: "overdue-share",
      label: "Overdue share of receivables",
      reason:
        "Overdue or total receivables are unavailable, or receivables are zero.",
    });
  } else if (model.overdueShare.share * 100 >= t.overdueSharePct) {
    insights.push({
      id: "overdue-share",
      severity:
        model.overdueShare.share * 100 >= t.overdueSharePct * 2
          ? "high"
          : "medium",
      finding: `${formatPercent(model.overdueShare.share * 100)} of receivables are overdue (${compact(model.overdueShare.overdue)} of ${compact(model.overdueShare.receivables)}).`,
      why: "This shows the portion of receivables that is past due and available for review; it does not indicate collectability.",
      evidence: `Overdue receivables ÷ receivables as of ${model.context.asOf}. Threshold: ${t.overdueSharePct}% (draft).`,
      action: {
        label: "Review overdue invoices",
        to: "/invoices",
        permission: "sales.view",
      },
    });
  }

  if (!model.receivablesAging.ok) {
    skipped.push({
      id: "aged-over-90",
      label: "Receivables older than 90 days",
      reason: unavailableReason(model.receivablesAging.reason),
    });
  } else {
    const aging = model.receivablesAging.value;
    if (
      aging.over90Share !== undefined &&
      aging.over90Share * 100 >= t.over90SharePct
    ) {
      const bucket = aging.buckets.find((b) => b.key === "over_90");
      insights.push({
        id: "aged-over-90",
        severity: "high",
        finding: `${formatPercent(aging.over90Share * 100)} of receivables are older than 90 days (${compact(bucket?.amount ?? 0)} across ${bucket?.count ?? 0} invoices).`,
        why: "This identifies balances aged over 90 days for review; aging alone does not establish recoverability.",
        evidence: `Receivables aging as of ${model.context.asOf}. Threshold: ${t.over90SharePct}% (draft).`,
        action: {
          label: "Review invoices",
          to: "/invoices",
          permission: "sales.view",
        },
      });
    }
  }

  if (model.noDueDate.ok && model.noDueDate.value.count > 0) {
    insights.push({
      id: "no-due-date",
      severity: "info",
      finding: `${model.noDueDate.value.count} receivable invoice${model.noDueDate.value.count === 1 ? " has" : "s have"} no due date (${compact(model.noDueDate.value.amount)}).`,
      why: "Aging uses the document date for these, so they may look more or less overdue than they really are. This is a data-quality issue, not delinquency.",
      evidence: `Receivables without a due date as of ${model.context.asOf}.`,
      action: {
        label: "Open invoices",
        to: "/invoices",
        permission: "sales.view",
      },
    });
  } else if (!model.noDueDate.ok) {
    skipped.push({
      id: "no-due-date",
      label: "Receivables without a due date",
      reason: unavailableReason(model.noDueDate.reason),
    });
  }

  if (!model.customers.ok) {
    skipped.push({
      id: "concentration",
      label: "Customer concentration",
      reason: unavailableReason(model.customers.reason),
    });
  } else {
    const top = model.customers.value.rows[0];
    if (top?.share !== undefined && top.share * 100 >= t.topCustomerSharePct) {
      insights.push({
        id: "concentration",
        severity: "medium",
        finding: `${top.name} holds ${formatPercent(top.share * 100)} of total receivables (${compact(top.amount)}).`,
        why: "This is the largest listed customer balance as a share of total receivables; it does not indicate payment behavior.",
        evidence: `Largest listed customer balance ÷ total receivables as of ${model.context.asOf}. Threshold: ${t.topCustomerSharePct}% (draft).`,
        action: {
          label: "Open customer",
          to: `/masters/parties/${top.id}`,
          permission: "party.view",
        },
      });
    }
  }

  if (model.pendingApprovals.state === "ok") {
    if (model.pendingApprovals.value > 0) {
      insights.push({
        id: "pending-approvals",
        severity: "info",
        finding: `${model.pendingApprovals.value} item${model.pendingApprovals.value === 1 ? " is" : "s are"} waiting for approval.`,
        why: "Items waiting for approval are not yet posted, so they are missing from the figures on this page.",
        evidence: `Pending approvals as of ${model.context.asOf}.`,
      });
    }
  } else {
    skipped.push({
      id: "pending-approvals",
      label: "Pending approvals",
      reason: unavailableReason(model.pendingApprovals.reason),
    });
  }

  insights.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
  return { insights, skipped };
}
