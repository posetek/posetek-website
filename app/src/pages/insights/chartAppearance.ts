import type { Plugin } from "chart.js";
import { createContext, useContext } from "react";
import { CHART_AXIS, CHART_THEME } from "./chartTheme";

const dark = {
  axis: CHART_AXIS,
  legend: CHART_THEME.textStrong,
  barBorder: {},
  lineColor: (color: string) => color,
};

const lightLines: Record<string, string> = {
  [CHART_THEME.accent]: "#527f12",
  [CHART_THEME.series[3]]: "#247491",
  [CHART_THEME.series[5]]: "#77599c",
  [CHART_THEME.warning]: "#975d10",
  [CHART_THEME.neutral]: "#586e65",
};

export const lightChartAppearance = {
  axis: { ...CHART_AXIS, ticks: { color: "#4b6255" }, grid: { color: "#dbe3dd" } },
  legend: "#354b3f",
  barBorder: { borderWidth: 1, borderColor: "#54725e" },
  lineColor: (color: string) => lightLines[color] ?? color,
};

export const ChartAppearance = createContext<(typeof lightChartAppearance | typeof dark) & { plugins?: Plugin[] }>(dark);

export function useChartSurface() {
  return useContext(ChartAppearance);
}
