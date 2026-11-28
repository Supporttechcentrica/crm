import { type Permission } from "../../shared/permissions";
import { DashboardSummaryView } from "./DashboardSummaryView";

export type DashboardState = "ready" | "loading" | "empty" | "error";

export function DashboardStateControl({
  state,
  onChange,
  label = "Preview dashboard state",
}: {
  state: DashboardState;
  onChange: (state: DashboardState) => void;
  label?: string;
}) {
  return (
    <div className="state-preview" role="group" aria-label={label}>
      <span>State:</span>
      {(
        [
          ["ready", "Normal"],
          ["loading", "Loading"],
          ["empty", "Empty"],
          ["error", "Error"],
        ] as const
      ).map(([value, buttonLabel]) => (
        <button
          type="button"
          key={value}
          aria-pressed={state === value}
          onClick={() => onChange(value)}
        >
          {buttonLabel}
        </button>
      ))}
    </div>
  );
}

export type DashboardPageProps = {
  companyId: string;
  permissions: Permission[];
  permissionsAvailable: boolean;
  userName?: string;
  companyName?: string;
};

export function DashboardPage(props: DashboardPageProps) {
  return <DashboardSummaryView {...props} view="dashboard" />;
}
