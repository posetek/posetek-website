import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { assessmentTeam, organizationMeasure, type OrganizationSeries, type SharedTeam } from "./reportData";
import { TeamAnalysis } from "./TeamAnalysis";
import { TeamResults } from "./TeamResults";

const assessments = [
  { id: "week", label: "Winter assessment", startDate: "2025-01-06", endDate: "2025-01-07" },
  { id: "separate", label: "Testing date · Jan 7", startDate: "2025-01-07", endDate: "2025-01-07" },
];
const prior = { label: "Sprint", result: "3.14 s", date: "2025-01-06", source: "Player Stats" };
const makeup = { label: "Broad jump", result: "4.2 ft", date: "2025-01-07" };
const missing = { label: "Sprint", result: null };
const team: SharedTeam = {
  team: "Example", gender: "girls", club: "Example club", asOf: "2025-01-08", assessments,
  athletes: [{ name: "Player A", workouts: 0, testingAttempts: 4, followUp: true,
    report: { date: "Latest results", comparisonLabel: "Team average", notes: [], metrics: [prior, makeup],
      history: [{ assessmentId: "week", notes: [], metrics: [prior, makeup] },
        { assessmentId: "separate", notes: [], metrics: [missing, { ...makeup, result: null }] }] } }],
  organizationPathway: { through: "2025-01-07", gender: "girls", series: [{
    test: "Sprint", ageBasis: "team-band", unit: "m/s", teamMean: null, teamCount: null, description: "Speed at 5 m.",
    groups: [{ age: 8, status: "unavailable", count: null, mean: null }, { age: 9, status: "small-group", count: 3, mean: null },
      { age: 10, status: "published", count: 5, mean: 4.2 }],
  }] },
};
describe("approved report history", () => {
  it("preserves an earlier valid sprint on latest and isolates same-day and makeup scores by assessment", () => {
    expect(assessmentTeam(team).athletes[0].report?.metrics).toEqual([prior, makeup]);
    expect(assessmentTeam(team, assessments[0]).athletes[0].report?.metrics).toEqual([prior, makeup]);
    expect(assessmentTeam(team, assessments[1]).athletes[0].report?.metrics.every(m => m.result === null)).toBe(true);
    expect(assessmentTeam(team).athletes[0].report?.metrics).toEqual([prior, makeup]);
  });
  it("shows a latest-results selector, the source of a score and the actual assessment for rankings", () => {
    const html = renderToStaticMarkup(<TeamResults teams={[team]} active={0} navigation={{ section: "results", firstInput: false, open: () => {}, close: () => {} }} onSelectTeam={() => {}} record={() => {}}/>);
    for (const label of ["Results from", "Latest score per test", "Winter assessment", "Testing date · Jan 7", "Player Stats", "Jan 6–7, 2025"]) expect(html).toContain(label);
  });
  it("uses the organization's complete axis with explicit gaps, sizes and a separate speed measure", () => {
    const html = renderToStaticMarkup(<TeamAnalysis team={team} mode="pathway" onModeChange={() => {}}/>);
    for (const label of ["Girls’ pathway", "U8", "U9", "U10", "No published mean", "Mean not reported", "4.2 m/s", "Team age band", "No comparable team reference"]) expect(html).toContain(label);
    expect(html.match(/class="cr-age-bar"/g)).toHaveLength(1);
    expect(html.match(/class="cr-age-gap"/g)).toHaveLength(2);
    expect(html).toContain("Count unavailable");
    expect(html).toContain("3 players");
  });

  it("requires matching published team and comparison gender even when the roster name suggests one", () => {
    const source = team.organizationPathway!;
    for (const [teamGender, pathwayGender] of [[undefined, undefined], ["boys", undefined], [undefined, "boys"], ["boys", "girls"]] as const) {
      const legacy: SharedTeam = { ...team, team: "Boys training group", gender: teamGender,
        organizationPathway: { ...source, gender: pathwayGender } };
      const html = renderToStaticMarkup(<TeamAnalysis team={legacy} mode="pathway" onModeChange={() => {}}/>);
      expect(html).toContain("comparison for the selected team’s gender is unavailable");
      expect(html).not.toContain("4.2 m/s");
    }
  });

  it("plots published means for groups of one to four, with a distinct optional recorded-time measure", () => {
    const source = team.organizationPathway!;
    const groups = [1, 2, 3, 4].map(count => ({ age: 8 + count, status: "published" as const, count, mean: count + .7 }));
    const base = { ...source.series[0], groups };
    const comparison: SharedTeam = { ...team, organizationPathway: { ...source, series: [
      { ...base, metric: "completionTime", unit: "s", protocolKey: "measured-10m", protocolLabel: "10 m course",
        groups: [{ age: 9, status: "published", count: 1, mean: 37.53 }] },
      { ...base, teamMean: 2.87, teamCount: 2 },
    ] } };
    const html = renderToStaticMarkup(<TeamAnalysis team={comparison} mode="pathway" onModeChange={() => {}}/>);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("Show completion time");
    expect(html).not.toContain("37.53 s");
    expect(html).not.toContain("Lower is faster");
    for (const label of ["1 player", "2 players", "3 players", "4 players", "1.7 m/s", "4.7 m/s", "2.87 m/s"]) expect(html).toContain(label);
    expect(html.match(/class="cr-age-bar"/g)).toHaveLength(4);
  });

  it("chooses the team's matching course, keeps explicit courses separate and never substitutes speed for missing times", () => {
    const speed = team.organizationPathway!.series[0];
    const narrow: OrganizationSeries = { ...speed, metric: "completionTime", unit: "s", protocolKey: "short", protocolLabel: "Short course",
      groups: [{ age: 11, status: "published", count: 1, mean: 5.7 }], teamMean: 5.7, teamCount: 1 };
    const broad: OrganizationSeries = { ...narrow, protocolKey: "long", protocolLabel: "Long course",
      groups: [{ age: 11, status: "published", count: 15, mean: 14.81 }], teamMean: null, teamCount: null };
    const rows = [broad, narrow, speed];
    const choice = { completionTime: true, unit: "", protocolKey: "" };
    expect(organizationMeasure(rows, "team-band", choice).selected).toBe(narrow);
    expect(organizationMeasure(rows, "team-band", { ...choice, completionTime: false }).selected).toBe(speed);
    expect(organizationMeasure(rows, "team-band", { ...choice, protocolKey: "long" }).selected).toBe(broad);
    expect(organizationMeasure([broad, { ...narrow, teamMean: null, teamCount: null }], "team-band", choice).selected).toBe(broad);
    const otherBasis = { ...narrow, ageBasis: "recorded-age" as const };
    expect(organizationMeasure([...rows, otherBasis], "recorded-age", { ...choice, protocolKey: "long" }).selected).toBeUndefined();
  });

  it("offers completion time for a confirmed two-marker station even before any times are published", () => {
    const source = team.organizationPathway!;
    const makeChart = (twoMarkerTests: string[]) => renderToStaticMarkup(<TeamAnalysis mode="pathway" onModeChange={() => {}}
      team={{ ...team, organizationPathway: { ...source, twoMarkerTests } }}/>);
    expect(makeChart(["Sprint"])).toContain("Show completion time");
    expect(makeChart([])).not.toContain("Show completion time");
    expect(organizationMeasure(source.series, "team-band", { completionTime: true, unit: "", protocolKey: "" }).selected).toBeUndefined();
  });
  it("puts a comparable team reference and recorded-age columns on the same vertical scale", () => {
    const source = team.organizationPathway!;
    const comparison: SharedTeam = { ...team, organizationPathway: { ...source, series: [{
      ...source.series[0], ageBasis: "recorded-age", teamMean: 10, teamCount: 6, groups: [
        { age: 11, status: "published", count: 5, mean: 4 },
        { age: 12, status: "incompatible", count: 8, mean: null },
      ],
    }] } };
    const html = renderToStaticMarkup(<TeamAnalysis team={comparison} mode="pathway" onModeChange={() => {}}/>);
    expect(html).toContain('class="cr-average-line" style="bottom:100%"');
    expect(html).toContain('class="cr-age-bar" style="height:40%"');
    for (const label of ["Age 11", "4 m/s", "5 players", "Age 12", "Different protocol", "8 players", "10 m/s", "6 players"]) {
      expect(html).toContain(label);
    }
  });
});
