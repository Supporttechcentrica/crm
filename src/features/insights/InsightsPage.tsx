import { useMemo, useRef, useState } from "react";
import { can, type Permission } from "../../shared/permissions";
import { useDashboardSummary } from "../shell/useDashboardSummary";
import { ExecutiveReadout } from "./ExecutiveReadout";
import { InsightFeed } from "./InsightFeed";
import { InsightsFilterBar } from "./InsightsFilterBar";
import { InsightsTicker } from "./InsightsTicker";
import { SkeletonBlock } from "./InsightsParts";
import {
  ControlsSection,
  CustomerSection,
  PerformanceSection,
  WorkingCapitalSection,
} from "./InsightsSections";
import { InsightsMotionProvider } from "./useInsightsMotion";
import { InsightsFxLayer } from "./useInsightsFx";
import { useInsightsTdsTcs } from "./useInsightsTdsTcs";
import {
  useInsightsOutstandingPayables,
  useInsightsVendorJournalHistory,
} from "./useInsightsPayables";
import {
  anchorFrom,
  buildFilters,
  buildInsightsModel,
  validateCustomRange,
  type CustomRange,
  type PeriodPreset,
} from "./insightsModel";
import "./insights.css";
import "./insightsFx.css";

export type InsightsPageProps = {
  companyId: string;
  companyName?: string;
  permissions: Permission[];
  permissionsAvailable: boolean;
};

const emptyRange: CustomRange = { from: "", to: "" };

function Notice({
  title,
  message,
  error = false,
  onRetry,
}: {
  title: string;
  message: string;
  error?: boolean;
  onRetry?: () => void;
}) {
  return (
    <section className={`ins-panel ins-state${error ? " is-error" : ""}`}>
      <h2>{title}</h2>
      <p role={error ? "alert" : "status"}>{message}</p>
      {onRetry ? (
        <button type="button" className="ins-button" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </section>
  );
}

function LoadingBody() {
  return (
    <div className="ins-body" aria-busy="true">
      <section className="ins-readout ins-readout--loading" aria-hidden="true">
        <div className="ins-readout-main">
          <SkeletonBlock lines={3} />
        </div>
        <div className="ins-readout-side">
          <SkeletonBlock lines={4} />
        </div>
      </section>
      <div className="ins-grid" aria-hidden="true">
        <section className="ins-panel ins-span-8">
          <SkeletonBlock lines={6} />
        </section>
        <section className="ins-panel ins-span-4">
          <SkeletonBlock lines={6} />
        </section>
        <section className="ins-panel ins-span-7">
          <SkeletonBlock lines={5} />
        </section>
        <section className="ins-panel ins-span-5">
          <SkeletonBlock lines={5} />
        </section>
      </div>
      <p className="sr-only" role="status">
        Loading insights.
      </p>
    </div>
  );
}

export function InsightsPage({
  companyId,
  companyName,
  permissions,
  permissionsAvailable,
}: InsightsPageProps) {
  const [preset, setPreset] = useState<PeriodPreset>("month");
  const [custom, setCustom] = useState<CustomRange>(emptyRange);
  const [applied, setApplied] = useState<ReturnType<
    typeof buildFilters
  > | null>(null);
  const [customError, setCustomError] = useState<string>();
  const motionRootRef = useRef<HTMLDivElement | null>(null);

  const hasPermission = can("accounting.report.view", permissions);
  const enabled = permissionsAvailable && hasPermission && Boolean(companyId);
  // `{}` lets the backend choose its default (current month to today).
  const filters = useMemo(() => applied ?? {}, [applied]);
  const summary = useDashboardSummary(companyId, filters, enabled);
  const anchor = summary.initialData ? anchorFrom(summary.initialData) : null;
  const lastGood = summary.lastGood;
  const shown = summary.data ?? lastGood;
  const model = useMemo(
    () => (shown ? buildInsightsModel(shown) : undefined),
    [shown],
  );
  const tdsTcsStats = useInsightsTdsTcs(
    companyId,
    model?.context.from ?? "",
    model?.context.to ?? "",
    model?.context.generatedAt ?? "",
    enabled &&
      can("sales.view", permissions) &&
      can("payment.view", permissions) &&
      Boolean(model),
  );
  const payableBills = useInsightsOutstandingPayables(
    companyId,
    model?.context.asOf ?? "",
    model?.context.generatedAt ?? "",
    enabled && can("payment.view", permissions) && Boolean(model),
  );
  const vendorJournalHistory = useInsightsVendorJournalHistory(
    companyId,
    model?.context.generatedAt ?? "",
    enabled &&
      can("party.view", permissions) &&
      can("accounting.view", permissions) &&
      Boolean(model),
  );
  const refreshing = summary.loading && Boolean(lastGood);
  // Changes whenever a new period or fresh data arrives, so the FX layer replays its count-ups.
  const fxSignature = model
    ? `${model.context.from}|${model.context.to}|${model.context.generatedAt ?? ""}`
    : "";

  function selectPreset(next: PeriodPreset) {
    setPreset(next);
    setCustomError(undefined);
    if (next === "custom") {
      if (!custom.from && anchor)
        setCustom({
          from: model?.context.from ?? "",
          to: model?.context.to ?? anchor.asOf,
        });
      return;
    }
    if (next === "month" && !anchor) return;
    if (anchor) setApplied(buildFilters(next, anchor, custom));
  }

  function applyCustom() {
    const message = validateCustomRange(custom, anchor?.asOf);
    setCustomError(message);
    if (!message && anchor) setApplied(buildFilters("custom", anchor, custom));
  }

  function reset() {
    setPreset("month");
    setCustom(emptyRange);
    setCustomError(undefined);
    setApplied(null);
  }

  if (!companyId) {
    return (
      <div className="ins-page">
        <Notice
          title="Select a company"
          message="Choose a company to load its insights."
        />
      </div>
    );
  }
  if (!permissionsAvailable) {
    return (
      <div className="ins-page">
        <Notice
          title="Checking report access"
          message="Insights will load when company permissions are available."
        />
      </div>
    );
  }
  if (!hasPermission) {
    return (
      <div className="ins-page">
        <Notice
          title="Insights access required"
          message="Your company role does not include accounting.report.view."
          error
        />
      </div>
    );
  }

  const filterBar = (
    <InsightsFilterBar
      companyName={companyName}
      preset={preset}
      onPreset={selectPreset}
      custom={custom}
      onCustomChange={setCustom}
      onApplyCustom={applyCustom}
      customError={customError}
      maxDate={anchor?.asOf}
      financialYearLabel={anchor?.fyName}
      canReset={applied !== null || preset !== "month"}
      onReset={reset}
      ready={anchor !== null}
      busy={summary.loading}
      model={model}
    />
  );

  return (
    <div className="ins-page">
      {filterBar}
      {summary.loading && !lastGood ? (
        <LoadingBody />
      ) : summary.error && !summary.data ? (
        <Notice
          title="Insights unavailable"
          message={summary.error}
          error
          onRetry={summary.retry}
        />
      ) : model && permissionsAvailable ? (
        <div
          ref={motionRootRef}
          className={`ins-body${refreshing ? " is-refreshing" : ""}`}
          aria-busy={refreshing}
        >
          <InsightsMotionProvider rootRef={motionRootRef}>
            <InsightsFxLayer signature={fxSignature} />
            {refreshing ? (
              <p className="ins-refreshing" role="status">
                Updating for the new period…
              </p>
            ) : null}
            {summary.error && lastGood ? (
              <Notice
                title="Refresh failed"
                message={`Showing the last successful results. ${summary.error}`}
                error
                onRetry={summary.retry}
              />
            ) : null}
            <InsightsTicker model={model} />
            <ExecutiveReadout model={model} permissions={permissions} />
            <PerformanceSection
              model={model}
              permissions={permissions}
              tdsTcsStats={tdsTcsStats}
            />
            <WorkingCapitalSection
              model={model}
              permissions={permissions}
              payableBills={payableBills}
              vendorJournalHistory={vendorJournalHistory}
            />
            <CustomerSection model={model} permissions={permissions} />
            <ControlsSection model={model} permissions={permissions} />
            <InsightFeed model={model} permissions={permissions} />
          </InsightsMotionProvider>
        </div>
      ) : (
        <Notice
          title="Insights unavailable"
          message="The summary returned no data. Retry the request."
          error
          onRetry={summary.retry}
        />
      )}
    </div>
  );
}
