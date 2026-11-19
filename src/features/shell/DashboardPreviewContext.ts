import { createContext } from "react";

export type DashboardState = "loading" | "empty" | "error" | "ready";

export type DashboardPreview = {
  state: DashboardState;
  setState: (state: DashboardState) => void;
};

export const DashboardPreviewContext = createContext<DashboardPreview | null>(
  null,
);
