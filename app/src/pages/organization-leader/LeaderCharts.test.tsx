import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { shiftDate } from "../insights/lib/expandedQuery";
import LeaderCharts, { type ChartView } from "./LeaderCharts";
import type { LeaderDay, LeaderReport } from "./leaderReport";

vi.mock("../../lib/firebase", () => ({ cloud: {} }));
vi.mock("../../lib/organization-data", () => ({ clubCall: vi.fn() }));

const day: LeaderDay = { date: "2026-11-01", activePlayers: 2, collectedPlayers: 3, activeMinutes: 30,
  webMinutes: 20, iosMinutes: 15, featureMinutes: { workout: 20, results: 10 }, workoutsStarted: 1, workoutsCompleted: 1, recordedMinutes: 8 };
const report: LeaderReport = {
  organizationId: "club-a", organizationName: "Club A", teamId: "local-team", startDate: day.date, endDate: "2026-11-02",
  teams: [{ id: "local-team", name: "Team A" }], teamRows: [], coachActivity: { outreach: [], ranking: [] },
  totals: { roster: 4, activePlayers: 2, returningPlayers: 0, collectedPlayers: 3, activeMinutes: 30, workoutsStarted: 1, workoutsCompleted: 1, recordedMinutes: 8, estimatedMinutes: null },
  daily: [day, { date: "2026-11-02", activePlayers: 0, collectedPlayers: 3, activeMinutes: 0, webMinutes: 0, iosMinutes: 0, featureMinutes: {},
    workoutsStarted: 0, workoutsCompleted: 0, recordedMinutes: null }],
  breakdowns: {
    usage: { statuses: { active: 2, inactive: 1, notCollected: 1, returning: 0 }, webMinutes: 20, iosMinutes: 15, overlapMinutes: 5, featureMinutes: { workout: 20, results: 10 } },
    workouts: { statuses: { none: 3, completed: 1, inProgress: 0, endedEarly: 0, abandoned: 0 },
      outcomes: { completed: 1, inProgress: 0, endedEarly: 0, abandoned: 0, unknown: 0 }, types: [{ key: "unknown", started: 1, completed: 1 }] }
  }
};
const render = (view: ChartView, input = report) => renderToStaticMarkup(<LeaderCharts report={input} view={view} onView={() => {}}/>);

describe("organization leader charts", () => {
  it("puts the three most recently active profiles under Players and keeps the full list collapsed", () => {
    const activePlayerRows = Array.from({ length: 31 }, (_, index) => ({
      displayName: "Roster Player " + index, teamId: index === 30 ? null : "local-team",
      activeMinutes: index / 10 + 0.01, lastActiveDate: index === 2 || index === 30 ? report.endDate : day.date,
    }));
    const input = { ...report, teamId: null, totals: { ...report.totals, roster: 31, activePlayers: 31, collectedPlayers: 31 }, activePlayerRows };
    const html = render("players", input);
    expect(html).toContain("Show all 31 active players");
    expect(html).toContain('aria-expanded="false"');
    expect(html.match(/<th scope="row">Roster Player (\d+)/g)).toEqual([30, 2, 29].map(i => '<th scope="row">Roster Player ' + i));
    expect(html.indexOf("Roster Player 30")).toBeLessThan(html.indexOf("Player engagement"));
    expect(html).toContain('data-label="Team">Unassigned');
    for (const view of ["usage", "workouts"] as const) expect(render(view, input)).not.toContain("Roster Player");
  });
  it("shows small lists directly and distinguishes positive sub-minute activity, known zero and unavailable", () => {
    const player = { displayName: "Sample player", teamId: report.teamId, activeMinutes: 0.01, lastActiveDate: null };
    const html = render("players", { ...report, activePlayerRows: [player, player] });
    expect(html.match(/<th scope="row">Sample player/g)).toHaveLength(2);
    expect(html).toContain("&lt;0.1 min");
    expect(html).not.toContain("Show all");
    expect(render("players", { ...report, activePlayerRows: [] })).toContain("No players had measured activity");
    for (const value of [null, undefined]) expect(render("players", { ...report, activePlayerRows: value })).toContain("Active player names are unavailable");
  });
  it("uses Admin tabs and charts for period engagement and daily distinct players", () => {
    const html = render("players");
    expect(html).toContain('aria-label="Report charts"');
    for (const label of ["Players", "Time usage", "Workouts", "Player engagement", "Player activity by day", "View chart data"]) expect(html).toContain(label);
    expect(html).toMatch(/Active on one day<\/span><\/th><td>2<\/td><td>50%/);
    expect(html).toContain('<th scope="row">Nov 2</th><td>0</td><td>3</td>');
    expect(html).not.toContain("Workout outcomes");
    expect(html).not.toContain("href=");
  });
  it("keeps all-time breakdowns and offers weekly detail when the full day series is omitted", () => {
    const allTime: LeaderReport = { ...report, period: "allTime", startDate: "2022-09-01", daily: undefined };
    for (const [view, title] of [["players", "Player engagement"], ["usage", "Active use by platform"], ["workouts", "Workout outcomes"]] as const) {
      const html = renderToStaticMarkup(<LeaderCharts report={allTime} view={view} onView={() => {}} onOpenWeek={() => {}}/>);
      expect(html).toContain(title);
      expect(html).toContain("View this week");
      expect(html).not.toContain("history is unavailable");
    }
  });
  it("uses exclusive platform minutes and the canonical feature buckets while respecting the page date filter", () => {
    const html = render("usage");
    expect(html).toMatch(/Website only<\/span><\/th><td>15<\/td><td>50%/);
    expect(html).toMatch(/Both at once<\/span><\/th><td>5<\/td><td>17%/);
    expect(html).toMatch(/Training<\/span><\/th><td>20<\/td><td>67%/);
    expect(html).toContain('aria-label="Daily usage display"');
    expect(html).not.toContain("Daily usage range");
    expect(html).toContain('<th scope="row">2026-11-01</th><td>30</td><td>20</td>');
    expect(html).toContain('<th scope="row">2026-11-02</th><td>0</td><td>0</td>');
  });
  it("covers the full selected season in the daily chart", () => {
    const startDate = "2025-12-03", days = Array.from({ length: 365 }, (_, index) => ({ ...day, date: shiftDate(startDate, index) }));
    const html = render("usage", { ...report, startDate, endDate: days[364].date, daily: days });
    expect(html).toContain('<th scope="row">2025-12-03</th><td>30</td>');
    expect(html).toContain('<th scope="row">2026-12-02</th><td>30</td>');
  });
  it("keeps unavailable sources separate from observed zeroes, and keeps the legacy overview usable", () => {
    const withoutSeries = { ...report, daily: undefined, breakdowns: undefined };
    expect(render("players", withoutSeries)).toContain("Daily player counts are unavailable");
    expect(render("usage", withoutSeries)).toContain("Daily and weekly usage history is unavailable");
    expect(render("workouts", withoutSeries)).toContain("Weekly workout activity is unavailable");
    expect(render("players", { ...report, daily: [day, day] })).toContain("Daily player counts are unavailable");
    const lostUsage = { ...report, totals: { ...report.totals, usageComplete: false } };
    expect(render("players", lostUsage)).not.toContain("Player engagement");
    expect(render("usage", lostUsage)).toContain("Usage reporting unavailable");
    expect(render("workouts", lostUsage)).toContain("Workout outcomes");
    expect(render("workouts", { ...report, totals: { ...report.totals, workoutsComplete: false } })).toContain("Workout reporting unavailable");
  });
  it("handles an older breakdown missing a canonical category without changing other charts", () => {
    const drift = structuredClone(report);
    Reflect.deleteProperty(drift.breakdowns!.usage.statuses!, "notCollected");
    Reflect.deleteProperty(drift.breakdowns!.workouts.outcomes!, "unknown");
    expect(render("players", drift)).toContain("The engagement breakdown is unavailable");
    const html = render("workouts", drift);
    expect(html).toContain("Workout outcomes are unavailable");
    expect(html).toContain("Has a completed log");
  });
  it("shows measured platform time even when the other platform has no collection", () => {
    const breakdowns = { ...report.breakdowns!, usage: { ...report.breakdowns!.usage, iosMinutes: null, overlapMinutes: null } };
    const html = render("usage", { ...report, breakdowns });
    expect(html).toContain('<th scope="row">Website</th><td>20</td>');
    expect(html).toContain('<th scope="row">iOS app</th><td>Not collected</td>');
    expect(html).not.toContain("Both at once");
    const days = [{ ...day, date: "2026-11-01", activeMinutes: null, activePlayers: null, collectedPlayers: 0, featureMinutes: null }, report.daily![1]];
    expect(render("players", { ...report, daily: days })).toContain('<th scope="row">Nov 1</th><td>Not collected</td><td>0</td>');
  });
  it("plots every team and unassigned players using measured counts, including activity beyond the first eight teams", () => {
    const teamRows = Array.from({ length: 10 }, (_, index) => ({ ...report.totals, teamId: String(index), teamName: "Team " + index,
      activePlayers: index === 8 ? 3 : 1, workoutsStarted: index === 8 ? 11 : 0, workoutsCompleted: index === 8 ? 4 : 0,
      usageComplete: index !== 5, workoutsComplete: index !== 7 }));
    const organization = { ...report, teamId: null, teamRows: [...teamRows.reverse(), { ...report.totals, teamId: null, teamName: "Unassigned" }] };
    const players = render("players", organization), workouts = render("workouts", organization);
    for (const html of [players, workouts]) {
      expect(html).toContain("10 teams + unassigned players");
      for (const row of teamRows) expect(html).toContain('<th scope="row">' + row.teamName + '</th>');
      expect(html).toContain('<th scope="row">Unassigned players</th>');
      expect(html).toContain('role="region" aria-label="');
    }
    expect(players).toContain('<th scope="row">Team 5</th><td>Unavailable</td><td>4<span');
    expect(players.indexOf('scope="row">Team 8')).toBeLessThan(players.indexOf('scope="row">Team 0'));
    expect(workouts).toMatch(/scope="row">Team 8<\/th><td>11<span[^]*?width:100%[^]*?<\/td><td>4<span[^]*?width:36\.36/);
    expect(workouts).toMatch(/scope="row">Team 0<\/th><td>0<span[^>]*><\/span><\/td><td>0<span/);
    expect(workouts).toContain('<th scope="row">Team 7</th><td>Unavailable</td><td>Unavailable</td>');
    const workoutOrder = ["Team 8", "Unassigned players", "Team 0", "Team 9", "Team 7"];
    const offsets = workoutOrder.map(label => workouts.indexOf('<th scope="row">' + label + '</th>'));
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(render("players", { ...organization, teamId: "5" })).not.toContain("Player activity by team");
    expect(render("workouts", { ...organization, teamRows: [] })).not.toContain("Workout activity by team");
  });
  it("shows completions for a single team in a period with no starts and handles incomplete legacy counts", () => {
    const row = { ...report.totals, teamId: "only", teamName: "Only team", workoutsStarted: 0, workoutsCompleted: 2 };
    const html = render("workouts", { ...report, teamId: null, teamRows: [row] });
    expect(html).toContain("1 team");
    expect(html).toMatch(/Only team<\/th><td>0<span[^>]*><\/span><\/td><td>2<span[^]*?width:100%/);
    Reflect.deleteProperty(row, "workoutsStarted");
    expect(render("workouts", { ...report, teamId: null, teamRows: [row] })).toContain('Only team</th><td>Unavailable</td><td>2<span');
  });
  it("distinguishes player status, event outcomes, unknown type and date-based starts/completions", () => {
    const html = render("workouts");
    for (const label of ["Player workout status", "Workout outcomes", "Workouts by type", "Workout activity by week", "Completed as logged", "No ending record"]) expect(html).toContain(label);
    expect(html).toContain('<th scope="row">Type unavailable</th><td>1</td><td>1</td>');
    expect(html).toContain('<th scope="row">Oct 26</th><td>1</td><td>1</td>');
    expect(html).toContain('<th scope="row">Nov 2</th><td>0</td><td>0</td>');
    const emptyTypes = { ...report.breakdowns!, workouts: { ...report.breakdowns!.workouts, types: [] } };
    expect(render("workouts", { ...report, breakdowns: emptyTypes })).toContain("No workouts in this period.");
  });
});
