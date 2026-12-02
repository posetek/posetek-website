import type { ReactNode } from "react";
import { ChartAppearance, lightChartAppearance } from "./chartAppearance";

export function LightChartSurface({ children }: { children: ReactNode }) {
  return <ChartAppearance.Provider value={lightChartAppearance}>{children}</ChartAppearance.Provider>;
}
