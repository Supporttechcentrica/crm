import {
  formatDate,
  formatRange,
  type CustomRange,
  type InsightsModel,
  type PeriodPreset,
} from "./insightsModel";

const presets: Array<{ value: PeriodPreset; label: string }> = [
  { value: "month", label: "This month" },
  { value: "quarter", label: "This quarter" },
  { value: "financial-year", label: "Financial year" },
  { value: "custom", label: "Custom range" },
];

type Props = {
  companyName?: string;
  preset: PeriodPreset;
  onPreset: (preset: PeriodPreset) => void;
  custom: CustomRange;
  onCustomChange: (range: CustomRange) => void;
  onApplyCustom: () => void;
  customError?: string;
  maxDate?: string;
  financialYearLabel?: string;
  canReset: boolean;
  onReset: () => void;
  /** Presets other than the default need a loaded "today" to be computed. */
  ready: boolean;
  busy: boolean;
  model?: InsightsModel;
};

export function InsightsFilterBar({
  companyName,
  preset,
  onPreset,
  custom,
  onCustomChange,
  onApplyCustom,
  customError,
  maxDate,
  financialYearLabel,
  canReset,
  onReset,
  ready,
  busy,
  model,
}: Props) {
  const context = model?.context;
  const generated = context?.generatedAt
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(context.generatedAt))
    : undefined;

  return (
    <section
      className="ins-filters"
      aria-label="Analysis filters"
      aria-busy={busy}
    >
      <div className="ins-filters-row">
        <fieldset className="ins-presets">
          <legend>Reporting period</legend>
          <div role="group" aria-label="Reporting period">
            {presets.map((option) => (
              <button
                type="button"
                key={option.value}
                aria-pressed={preset === option.value}
                disabled={!ready && option.value !== "month"}
                onClick={() => onPreset(option.value)}
              >
                {option.value === "financial-year" && financialYearLabel
                  ? financialYearLabel
                  : option.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="ins-compare">
          <span className="ins-field-label">Compare with</span>
          <span
            className="ins-compare-value"
            title="The API compares each metric with the immediately preceding period of the same length. Prior-year and custom comparisons are not available."
          >
            Previous period of equal length
          </span>
        </div>

        <button
          type="button"
          className="ins-reset"
          onClick={onReset}
          disabled={!canReset || busy}
        >
          Reset filters
        </button>
      </div>

      {preset === "custom" ? (
        <div className="ins-custom">
          <label>
            <span>From</span>
            <input
              type="date"
              value={custom.from}
              max={custom.to || maxDate}
              onChange={(event) =>
                onCustomChange({ ...custom, from: event.target.value })
              }
            />
          </label>
          <label>
            <span>To</span>
            <input
              type="date"
              value={custom.to}
              min={custom.from || undefined}
              max={maxDate}
              onChange={(event) =>
                onCustomChange({ ...custom, to: event.target.value })
              }
            />
          </label>
          <button
            type="button"
            className="ins-button"
            onClick={onApplyCustom}
            disabled={busy}
          >
            Apply range
          </button>
          {customError ? (
            <p className="ins-field-error" role="alert">
              {customError}
            </p>
          ) : null}
        </div>
      ) : null}

      <dl className="ins-context">
        <div>
          <dt>Company</dt>
          <dd>{companyName ?? "Selected company"}</dd>
        </div>
        <div>
          <dt>Currency</dt>
          <dd>{context?.currency ?? "INR"}</dd>
        </div>
        <div>
          <dt>Period</dt>
          <dd>
            {context ? formatRange(context.from, context.to) : "Loading…"}
          </dd>
        </div>
        <div>
          <dt>Compared with</dt>
          <dd>
            {context?.comparisonFrom
              ? formatRange(context.comparisonFrom, context.comparisonTo)
              : "Previous period of equal length"}
          </dd>
        </div>
        <div>
          <dt>Balances as of</dt>
          <dd>{context ? formatDate(context.asOf) : "Loading…"}</dd>
        </div>
        <div>
          <dt>Generated</dt>
          <dd>{generated ?? "—"}</dd>
        </div>
      </dl>
    </section>
  );
}
