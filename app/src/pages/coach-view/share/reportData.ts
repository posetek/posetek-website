import type { Metric } from "../CoachStandings";
import type { RosterAthlete } from "../CoachRoster";
import type { ScheduleSnapshot } from "./CoachSchedule";

export function hasScore(metric?: Metric): metric is Metric & { result: string } {
  const result = metric?.result?.trim();
  return Boolean(result && !/^(?:unavailable|unscored|not available|not recorded|n\/a|[-–—])$/i.test(result));
}

type Milestones = {
  signedIn: boolean | null;
  firstWorkoutCompleted: boolean | null;
  timerMinutes?: number | null;
  timerRecords?: number | null;
};
export type Assessment = { id: string; label: string; startDate: string; endDate: string };
export type HistoryEntry = { assessmentId: string; notes: string[]; metrics: Metric[] };
export type TeamGender = "boys" | "girls";
export type OrganizationSeries = {
  test: string; ageBasis: "team-band" | "recorded-age";
  description: string; groups: { age: number; count: number | null; mean: number | null; status: "published" | "unavailable" | "small-group" | "incompatible" }[];
  teamMean: number | null; teamCount: number | null;
} & (
  | { metric?: undefined; unit: "s" | "m/s" | "in" | "ft" | "mph" | "m" | "cm" }
  | { metric: "completionTime"; unit: "s"; timingScope?: undefined; protocolKey: string; protocolLabel: string }
  | { metric: "completionTime"; unit: "s"; timingScope: "as-tested"; teamMean: null; teamCount: null }
);

/** Resolve one measurement and course within the selected station and age grouping. */
export function organizationMeasure(rows: OrganizationSeries[], basis: OrganizationSeries["ageBasis"],
  choice: { unit: string; protocolKey: string; completionTime: boolean }) {
  const measurements = rows.filter(row => row.ageBasis === basis && !row.metric);
  const times = rows.filter(row => row.metric === "completionTime");
  const allDates = times.some(row => row.timingScope === "as-tested");
  const exactTimes = times.filter(row => row.timingScope !== "as-tested");
  const protocols = new Map(exactTimes.map(row => [row.protocolKey, row.protocolLabel]));
  function measuredPlayers(row: OrganizationSeries) {
    return row.groups.reduce((total, group) => total + (group.status === "published" ? group.count ?? 0 : 0), 0);
  }
  const groupedTimes = exactTimes.filter(row => row.ageBasis === basis).sort((a, b) =>
    Number(b.teamMean != null) - Number(a.teamMean != null) || measuredPlayers(b) - measuredPlayers(a));
  const protocol = protocols.has(choice.protocolKey) ? choice.protocolKey : allDates ? "" : (groupedTimes[0] ?? exactTimes[0])?.protocolKey;
  const selectedTime = protocol ? groupedTimes.find(row => row.protocolKey === protocol)
    : times.find(row => row.timingScope === "as-tested" && row.ageBasis === basis);
  const selected = choice.completionTime ? selectedTime
    : measurements.find(row => row.unit === choice.unit) ?? measurements[0];
  return { measurements, protocols, protocol, allDates, selected };
}
export type SharedAthlete = Omit<RosterAthlete, "report"> & { position?: string; report?: NonNullable<RosterAthlete["report"]> & { history?: HistoryEntry[] }; followUp: boolean; activity?: Milestones };
export const pathwayUnits = {
  "Vertical jump": "in", "Broad jump": "ft",
  "Left dribble": "s", "Right dribble": "s", "Sprint": "s", "Change of direction": "s",
} as const;

export type TeamTestComparison = {
  test: keyof typeof pathwayUnits;
  unit: (typeof pathwayUnits)[keyof typeof pathwayUnits];
  groups: { age: number; count: number; mean: number }[];
  teamMean: number | null;
  teamCount: number;
};
export type TeamAgeSeries = TeamTestComparison & { date: string };
export type TestingWindow = { startDate: string; endDate: string; pathway: TeamTestComparison[] };
export type SharedTeam = {
  layout?: string; team: string; shortName?: string; club: string; asOf: string; athletes: SharedAthlete[];
  pathway?: TeamAgeSeries[]; testingWindow?: TestingWindow; assessments?: Assessment[];
  gender?: TeamGender;
  schedule?: ScheduleSnapshot;
  organizationPathway?: { through: string; gender?: TeamGender; twoMarkerTests?: string[]; series: OrganizationSeries[] };
};

const windowDateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function formatTestingWindow({ startDate, endDate }: TestingWindow) {
  const start = new Date(startDate + "T12:00:00Z");
  const end = new Date(endDate + "T12:00:00Z");
  return windowDateFormat.formatRange(start, end).replace(/\s*–\s*/g, "–");
}

/** An older, explicitly opted-in offline report can contain only one staff roster. */
export function staffRosterIndex(teams: readonly { team: string }[], binding: unknown): number {
  if (binding === undefined) return teams.length === 1 ? 0 : -1;
  if (typeof binding !== "string" || !binding.trim()) return -1;
  const index = teams.findIndex(team => team.team === binding);
  return index !== -1 && !teams.slice(index + 1).some(team => team.team === binding) ? index : -1;
}

export function rosterName(team: SharedTeam) {
  return team.shortName || team.team.split(" — ")[0];
}

/** Use the assessment ID to keep unrelated testing on the same date separate. */
export function assessmentTeam(team: SharedTeam, assessment?: Assessment): SharedTeam {
  if (!assessment) return team;
  const window = team.testingWindow;
  const matches = team.assessments?.filter(item =>
    window && item.startDate === window.startDate && item.endDate === window.endDate);
  const pathway = window && matches?.length === 1 && matches[0].id === assessment.id &&
    assessment.startDate === window.startDate && assessment.endDate === window.endDate ? window.pathway : [];
  return { ...team, testingWindow: { ...assessment, pathway }, athletes: team.athletes.map(athlete => {
    if (!athlete.report) return athlete;
    const { report } = athlete;
    const entry = report.history?.find(item => item.assessmentId === assessment.id);
    return { ...athlete, report: { ...report, date: "", comparisonLabel: "Team average",
      notes: entry?.notes ?? [], metrics: entry?.metrics ?? report.metrics.map(({ label }) => ({ label, result: null })) } };
  }) };
}
