import { useId, useMemo } from "react";
import AdminTabs from "../admin/views/AdminTabs";
import { LeaderActivityChart as ActivityChart, LeaderBreakdownChart as BreakdownChart, LeaderChartSurface } from "./LeaderChartSurface";
import DailyUsageChart from "../insights/DailyUsageChart";
import { dailyUsageCategories, USAGE_CATEGORIES } from "../insights/lib/dailyUsage";
import { platformSlices, shortDate, USAGE_LABELS, weeklySeries, WORKOUT_LABELS, workoutTypeLabel } from "../insights/lib/expanded";
import { shiftDate } from "../insights/lib/expandedQuery";
import "../insights/insights.scss";
import { availableMetrics, LEADER_TIMEZONE } from "./leaderReport";
import type { LeaderDay, LeaderReport } from "./leaderReport";

const tabs = [["players", "Players"], ["usage", "Time usage"], ["workouts", "Workouts"]] as const;
export type ChartView = typeof tabs[number][0];
const displayTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: LEADER_TIMEZONE });
const measured = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

// Older reports have period totals only. A stale or truncated series cannot establish blank days.
function selectedDays(report: LeaderReport) {
  const days = report.daily;
  if (!Array.isArray(days) || !days.length || days.length > 365 || days.at(-1)?.date !== report.endDate) return null;
  return days.every((day, index) => day?.date === shiftDate(report.startDate, index)) ? days : null;
}

function ChartMessage({ title, children }: { title: string; children: string }) {
  return <section className="insights-card"><h2>{title}</h2><p className="insights-note">{children}</p></section>;
}

function statusSlices(values: Record<string, number> | null | undefined, labels: Record<string, string>) {
  if (!values || !Object.keys(labels).every(key => measured(values[key]) && Number.isInteger(values[key]))) return null;
  return Object.entries(labels).map(([key, label]) => ({ key, label, value: values[key] }));
}
const engagementLabels = { returning: USAGE_LABELS.returning, active: USAGE_LABELS.active, inactive: USAGE_LABELS.inactive, notCollected: USAGE_LABELS.notCollected };
const statusLabels = { completed: "Has a completed log", inProgress: WORKOUT_LABELS.inProgress, endedEarly: WORKOUT_LABELS.endedEarly, abandoned: WORKOUT_LABELS.abandoned, none: WORKOUT_LABELS.none };
const outcomeLabels = { completed: "Completed as logged", endedEarly: WORKOUT_LABELS.endedEarly, inProgress: WORKOUT_LABELS.inProgress, abandoned: WORKOUT_LABELS.abandoned, unknown: "Unknown ending" };

function Players({ report, days }: { report: LeaderReport; days: LeaderDay[] | null }) {
  const statuses = statusSlices(report.breakdowns?.usage?.statuses, engagementLabels);
  return <><div className="insights-grid">
    {statuses ? <BreakdownChart title="Player engagement" slices={statuses}
      note="Each rostered player appears once. Returning players were active on at least two Pacific dates. No active use requires tracking coverage."/>
      : <ChartMessage title="Player engagement">The engagement breakdown is unavailable for this report.</ChartMessage>}
    {days ? <ActivityChart title="Player activity by day" labels={days.map(day => shortDate(day.date))} rowLabel="Date" unit="players"
      series={[{ label: "Active players", values: days.map(day => day.activePlayers) }, { label: "Players with tracking", values: days.map(day => day.collectedPlayers) }]}
      note="Each bar counts distinct player profiles on that Pacific date. The period total counts each profile once."/>
      : report.period !== "allTime" && <ChartMessage title="Player activity by day">Daily player counts are unavailable for this report.</ChartMessage>}
  </div><p className="insights-note">Usage follows the player profile and includes activity by a linked guardian using that profile.</p></>;
}

function Usage({ report, days }: { report: LeaderReport; days: LeaderDay[] | null }) {
  const usage = report.breakdowns?.usage;
  const categories = dailyUsageCategories({ date: report.endDate, activeMinutes: report.totals.activeMinutes, featureMinutes: usage?.featureMinutes });
  const weeks = days && weeklySeries(days, ["webMinutes", "iosMinutes"], report.startDate, report.endDate);
  const period = { startDate: report.startDate, endDate: report.endDate, timeZone: LEADER_TIMEZONE };
  const website = usage?.webMinutes, ios = usage?.iosMinutes, overlap = usage?.overlapMinutes;
  return <>
    <div className="insights-grid">
      {measured(website) && measured(ios) && measured(overlap) && overlap <= Math.min(website, ios)
        ? <BreakdownChart title="Active use by platform" unit="minutes" slices={platformSlices({ webMinutes: website, iosMinutes: ios, overlapMinutes: overlap })}
          note="Each measured minute appears once. Simultaneous website and iOS use is shown in Both at once."/>
        : measured(website) || measured(ios)
          ? <ActivityChart title="Active use by platform" labels={["Website", "iOS app"]} rowLabel="Platform" unit="minutes"
            series={[{ label: "Observed", values: [website ?? null, ios ?? null] }]} note="The available totals include all measured use on each platform. A platform share requires coverage of both platforms and their overlap."/>
          : <ChartMessage title="Active use by platform">Platform time is unavailable for this report.</ChartMessage>}
      {categories ? <BreakdownChart title="Estimated active use by category" unit="minutes" slices={USAGE_CATEGORIES.map(category => ({ ...category, value: categories[category.key] }))}
        note="Each measured minute appears in one category. Training includes workouts, training, video and planning. Profile & overview uses overview activity. Social uses the feed."/>
        : <ChartMessage title="Estimated active use by category">The feature breakdown is unavailable for this report.</ChartMessage>}
    </div>
    {days && weeks ? <>
      <ActivityChart title="Estimated active use by week" labels={weeks.labels} unit="minutes"
        series={[{ label: "Website", values: weeks.values[0] }, { label: "iOS app", values: weeks.values[1] }]}
        note="Weeks start on Monday and include measured dates within the selected period. Platform totals can overlap. Total active use counts simultaneous use once."/>
      <DailyUsageChart days={days} period={period} selectedPeriodOnly/>
    </> : report.period !== "allTime" && <ChartMessage title="Estimated active use over time">Daily and weekly usage history is unavailable for this report.</ChartMessage>}
  </>;
}

function Workouts({ report, days }: { report: LeaderReport; days: LeaderDay[] | null }) {
  const workouts = report.breakdowns?.workouts;
  const statuses = statusSlices(workouts?.statuses, statusLabels);
  const outcomes = statusSlices(workouts?.outcomes, outcomeLabels);
  const types = Array.isArray(workouts?.types) && workouts.types.every(row => typeof row?.key === "string" && measured(row.started) && measured(row.completed))
    ? workouts.types : null;
  const weeks = days && weeklySeries(days, ["workoutsStarted", "workoutsCompleted"], report.startDate, report.endDate);
  return <>
    <div className="insights-grid">
      {statuses ? <BreakdownChart title="Player workout status" slices={statuses}
        note="Each player has one status. A completed log takes precedence, followed by no ending record, ended early, abandoned and no workout status."/>
        : <ChartMessage title="Player workout status">Player workout status is unavailable for this report.</ChartMessage>}
      {outcomes ? <BreakdownChart title="Workout outcomes" unit="logs" slices={outcomes}
        note="Each distinct workout has one outcome. The period includes workouts that ended and starts with no ending record. A player may have several workouts."/>
        : <ChartMessage title="Workout outcomes">Workout outcomes are unavailable for this report.</ChartMessage>}
    </div>
    {types && types.length > 0 ? <ActivityChart title="Workouts by type" rowLabel="Type" unit="workouts"
      labels={types.map(row => row.key === "unknown" ? "Type unavailable" : workoutTypeLabel(row.key))}
      series={[{ label: "Started", values: types.map(row => row.started) }, { label: "Completed as logged", values: types.map(row => row.completed) }]}
      note="Type unavailable includes saved workouts whose reporting record has no training category."/>
      : <ChartMessage title="Workouts by type">{types ? "No workouts in this period." : "Workout types are unavailable for this report."}</ChartMessage>}
    {weeks ? <ActivityChart title="Workout activity by week" labels={weeks.labels} unit="logs"
      series={[{ label: "Started", values: weeks.values[0] }, { label: "Completed as logged", values: weeks.values[1] }]}
      note="Weeks start on Monday. Starts use their start date. Completions use their end date, including workouts that began before the selected period."/>
      : report.period !== "allTime" && <ChartMessage title="Workout activity by week">Weekly workout activity is unavailable for this report.</ChartMessage>}
  </>;
}

function TeamComparison({ report, view }: { report: LeaderReport; view: "players" | "workouts" }) {
  if (report.teamId !== null) return null;
  const teams = report.teamRows.filter(row => row.teamId !== null)
    .sort((a, b) => a.teamName.localeCompare(b.teamName, "en") || a.teamId!.localeCompare(b.teamId!));
  if (teams.length < 2) return null;
  const shown = teams.slice(0, 8);
  const rows = shown.map(availableMetrics);
  const players = view === "players";
  return <>
    <ActivityChart title={players ? "Player activity by team" : "Workout activity by team"} rowLabel="Team" missingLabel="Unavailable" labels={shown.map(row => row.teamName)}
      unit={players ? "players" : "logs"}
      series={players ? [{ label: "Active players", values: rows.map(row => row.activePlayers) }, { label: "Rostered players", values: rows.map(row => row.roster) }]
        : [{ label: "Started", values: rows.map(row => row.workoutsStarted) }, { label: "Completed as logged", values: rows.map(row => row.workoutsCompleted) }]}
      note={players ? "Active players are distinct rostered profiles with measured use during this period. The team table includes tracking coverage."
        : "Starts and completions are counted independently for each team during the selected period."}/>
    {shown.length < teams.length && <p className="insights-note">Showing the first {shown.length} of {teams.length} teams alphabetically. The team table includes every team.</p>}
  </>;
}

function LeaderChartPanel({ report, view, days }: { report: LeaderReport; view: ChartView; days: LeaderDay[] | null }) {
  if (view === "workouts") return <>
    {report.totals.workoutsComplete === false
      ? <ChartMessage title="Workout reporting unavailable">Workout records could not be read for this selection.</ChartMessage>
      : <Workouts report={report} days={days}/>}
    <TeamComparison report={report} view={view}/>
  </>;
  return <>
    {report.totals.usageComplete === false
      ? <ChartMessage title="Usage reporting unavailable">Player usage records could not be read for this selection.</ChartMessage>
      : view === "players" ? <Players report={report} days={days}/> : <Usage report={report} days={days}/>}
    {view === "players" && <TeamComparison report={report} view={view}/>}
  </>;
}

export default function LeaderCharts({ report, view, onView, onOpenWeek }: { report: LeaderReport; view: ChartView; onView(view: ChartView): void; onOpenWeek?(): void }) {
  const days = useMemo(() => selectedDays(report), [report]);
  const id = useId();
  return <section className="leader-charts pt-insights" aria-label="Player and workout reports">
    <AdminTabs active={view} onChange={onView} idPrefix={id} label="Report charts" tabs={tabs} className="leader-chart-tabs"/>
    {tabs.map(([tab]) => <div id={id + "-panel-" + tab} key={tab} role="tabpanel" aria-labelledby={id + "-tab-" + tab} hidden={tab !== view} tabIndex={0}>
      {tab === view && <LeaderChartSurface><LeaderChartPanel report={report} view={view} days={days}/></LeaderChartSurface>}
    </div>)}
    {report.period === "allTime" && !days && <div className="leader-week-detail"><span>Select a week for daily detail.</span>
      {onOpenWeek && <button className="leader-button" type="button" onClick={onOpenWeek}>View this week</button>}</div>}
    {measured(report.asOfMillis) && Number.isFinite(new Date(report.asOfMillis).valueOf())
      && <p className="insights-note">Report as of {displayTime.format(report.asOfMillis)} Pacific time.</p>}
  </section>;
}
