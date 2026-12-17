import type { ComponentProps, ReactNode } from "react";
import { ActivityChart, BreakdownChart, sliceColor } from "../insights/BreakdownChart";
import { ChartAppearance } from "../insights/chartAppearance";
import { LeaderReportSections } from "./LeaderSectionMotion";
import { leaderChartEntry } from "./leaderChartEntry";
import { CHART_AXIS, CHART_THEME } from "../insights/chartTheme";

// Canvas paints need concrete colors. Keep the shared statuses recognizable on white
// and pass the same colors to the drawn marks and their exact-value table keys.
const inks: Record<string, string> = {
  [CHART_THEME.accent]: "#497c18",
  [CHART_THEME.good]: "#14643e",
  [CHART_THEME.warning]: "#915915",
  [CHART_THEME.danger]: "#963c33",
  [CHART_THEME.series[3]]: "#236d7b",
  [CHART_THEME.series[5]]: "#715e87",
  [CHART_THEME.neutral]: "#697d70",
  "#62766e": "#a5b6a9",
};
const ink = (color: string) => inks[color] ?? color;
const appearance = {
  axis: { ...CHART_AXIS, ticks: { color: "#476255", font: { family: "Manrope, sans-serif" } }, grid: { color: "#dce7de" } },
  legend: "#103a29",
  barBorder: { borderWidth: 1, borderColor: "#476255" },
  lineColor: ink,
  plugins: [leaderChartEntry],
};

export function LeaderChartSurface({ children }: { children: ReactNode }) {
  return <ChartAppearance.Provider value={appearance}><LeaderReportSections charts>{children}</LeaderReportSections></ChartAppearance.Provider>;
}

export function LeaderBreakdownChart({ slices, ...props }: ComponentProps<typeof BreakdownChart>) {
  return <BreakdownChart {...props} slices={slices.map((slice, index) => ({ ...slice, color: ink(sliceColor(slice, index)) }))}/>;
}

export function LeaderActivityChart({ series, ...props }: ComponentProps<typeof ActivityChart>) {
  const fills = ["#14643e", "#91ae74"];
  return <ActivityChart {...props} series={series.map((row, index) => ({ ...row, color: fills[index % fills.length] }))}/>;
}
