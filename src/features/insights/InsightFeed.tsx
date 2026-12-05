import { Link } from "react-router-dom";
import { can, type Permission } from "../../shared/permissions";
import { SectionTitle } from "./InsightsParts";
import {
  INSIGHT_RULES_VERSION,
  INSIGHT_THRESHOLDS_APPROVED,
  evaluateInsights,
} from "./insightRules";
import type { InsightsModel } from "./insightsModel";

const severityText = {
  high: "High",
  medium: "Medium",
  info: "For information",
} as const;
const severityGlyph = { high: "▲▲", medium: "▲", info: "●" } as const;

export function InsightFeed({
  model,
  permissions,
}: {
  model: InsightsModel;
  permissions: Permission[];
}) {
  const { insights, skipped } = evaluateInsights(model);
  return (
    <>
      <SectionTitle
        id="ins-findings"
        title="Findings"
        description="Each finding names the measure, the window it was measured over, and where to act."
      />
      <section className="ins-panel ins-span-12" aria-labelledby="ins-findings">
        <p className="ins-rules-note" role="note">
          Rules {INSIGHT_RULES_VERSION}.{" "}
          {INSIGHT_THRESHOLDS_APPROVED
            ? "Thresholds approved by Finance."
            : "Thresholds are drafts and are waiting for Finance approval."}
        </p>

        {insights.length === 0 ? (
          <p className="ins-empty" role="status">
            No rule was triggered for this period.
            {skipped.length > 0
              ? ` ${skipped.length} rule${skipped.length === 1 ? " was" : "s were"} skipped because data was unavailable.`
              : ""}
          </p>
        ) : (
          <ol className="ins-findings">
            {insights.map((insight) => (
              <li
                key={insight.id}
                className={`ins-finding ins-finding--${insight.severity}`}
              >
                <span className="ins-severity">
                  <span aria-hidden="true">
                    {severityGlyph[insight.severity]}
                  </span>
                  {severityText[insight.severity]}
                </span>
                <div className="ins-finding-body">
                  <p className="ins-finding-title">{insight.finding}</p>
                  <p>{insight.why}</p>
                  <p className="ins-finding-evidence">{insight.evidence}</p>
                </div>
                {insight.action &&
                can(insight.action.permission, permissions) ? (
                  <Link className="ins-button" to={insight.action.to}>
                    {insight.action.label}
                  </Link>
                ) : null}
              </li>
            ))}
          </ol>
        )}

        {skipped.length > 0 ? (
          <details className="ins-notes">
            <summary>Rules skipped ({skipped.length})</summary>
            <ul>
              {skipped.map((rule) => (
                <li key={rule.id}>
                  <strong>{rule.label}:</strong> {rule.reason}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>
    </>
  );
}
