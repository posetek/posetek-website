import { realDay, scheduleMonday } from "../../lib/organization-leader-dates";
import { shiftDate } from "../insights/lib/expandedQuery";
import type { LeaderScheduleEvent, LeaderScheduleTeam, LeaderWorkoutBlock } from "./leaderSchedule";

export type CalendarLayout = "month" | "week";
export type SessionCategory = "team" | "posetek";
export type CalendarDay = { date: string; sessions: LeaderScheduleEvent[] };
export type CalendarWeek = {
  weekStart: string; days: CalendarDay[]; anyDay: LeaderScheduleEvent[]; notes: string[];
  /** "notSet" when no team calendar covers any day of the week; null until the week has loaded. */
  calendarStatus: LeaderScheduleTeam["calendarStatus"] | null;
};

// Calendar labels are dates, not instants: format them at noon UTC so no zone shifts the day.
const asDate = (day: string) => new Date(day + "T12:00:00Z");
const utc = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
const longDayFormat = utc({ weekday: "long", month: "long", day: "numeric" });
const monthDayFormat = utc({ month: "long", day: "numeric" });
const monthTitleFormat = utc({ month: "long", year: "numeric" });
const shortMonthFormat = utc({ month: "short" });

export const longDay = (day: string) => longDayFormat.format(asDate(day));
export const monthDay = (day: string) => monthDayFormat.format(asDate(day));
export const monthTitle = (month: string) => monthTitleFormat.format(asDate(month + "-01"));
export const shortMonth = (day: string) => shortMonthFormat.format(asDate(day));
/** "Dec 7 – 13", "Nov 30 – Dec 6", "Dec 28 – Jan 3": short enough for a phone toolbar. */
export function weekTitle(weekStart: string) {
  const sunday = shiftDate(weekStart, 6);
  const end = (sunday.slice(5, 7) === weekStart.slice(5, 7) ? "" : shortMonth(sunday) + " ") + Number(sunday.slice(8));
  return shortMonth(weekStart) + " " + Number(weekStart.slice(8)) + " – " + end;
}

const monthPattern = /^(\d{4})-(0[1-9]|1[0-2])$/;
function monthLength(month: string) {
  const match = monthPattern.exec(month);
  if (!match) return 0;
  const year = Number(match[1]), index = Number(match[2]) - 1;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][index];
}
const mondayOnOrBefore = (day: string) => shiftDate(day, -((asDate(day).getUTCDay() + 6) % 7));
const isMonday = (day: string) => scheduleMonday(day) === day;

/** A week belongs to the month that holds its Thursday, so one `week` parameter serves both layouts. */
export function monthOfWeek(weekStart: string) {
  return shiftDate(weekStart, 3).slice(0, 7);
}

export function shiftMonth(month: string, delta: number) {
  const [year, value] = month.split("-").map(Number);
  const index = year * 12 + value - 1 + delta;
  return String(Math.floor(index / 12)).padStart(4, "0") + "-" + String((index % 12 + 12) % 12 + 1).padStart(2, "0");
}

/** The first Monday whose Thursday falls in the month, or null outside the supported calendar. */
export function firstWeekOfMonth(month: string): string | null {
  const first = month + "-01";
  if (!monthLength(month) || !realDay(first)) return null;
  const thursday = shiftDate(first, (4 - asDate(first).getUTCDay() + 7) % 7);
  const monday = shiftDate(thursday, -3);
  return isMonday(monday) ? monday : null;
}

/** The four to six Monday-start weeks that cover every day of the month. */
export function monthWeeks(month: string): string[] {
  const days = monthLength(month);
  if (!days || !realDay(month + "-01")) return [];
  const last = month + "-" + String(days).padStart(2, "0");
  const weeks: string[] = [];
  for (let index = 0, week = mondayOnOrBefore(month + "-01"); index < 6 && week <= last; index++, week = shiftDate(week, 7)) {
    if (isMonday(week)) weeks.push(week);
  }
  return weeks;
}

/** Previous or next month (desktop) or week (phone); null past either end of the supported calendar. */
export function stepPeriod(weekStart: string, layout: CalendarLayout, direction: 1 | -1): string | null {
  if (layout === "month") return firstWeekOfMonth(shiftMonth(monthOfWeek(weekStart), direction));
  const week = shiftDate(weekStart, 7 * direction);
  return isMonday(week) ? week : null;
}

export const weekDates = (weekStart: string) => Array.from({ length: 7 }, (_, index) => shiftDate(weekStart, index));

export function categoryOf(event: LeaderScheduleEvent): SessionCategory {
  return event.kind === "practice" || event.kind === "game" ? "team" : "posetek";
}
export const isPlanned = (event: LeaderScheduleEvent) => event.source === "programPlan";

export function clock(value: string) {
  const [hour, minute] = value.split(":");
  return (Number(hour) % 12 || 12) + ":" + minute + (Number(hour) < 12 ? " AM" : " PM");
}
export function timeRange(event: LeaderScheduleEvent, joiner = " – ") {
  if (!event.startTime) return null;
  return clock(event.startTime) + (event.endTime ? joiner + clock(event.endTime) : "");
}

/** What the session is, in the words the club already uses. */
export function kindLabel(event: LeaderScheduleEvent) {
  if (event.kind === "practice") return "Practice";
  if (event.kind === "game") return "Game";
  if (event.trainingType === "homework") return "Homework";
  return event.kind === "thirdDay" ? "Third-day training" : "Program training";
}

const genericLabel = { practice: /^(?:team )?(?:practice|training)$/i, game: /^(?:game|match)$/i };
/** The full title: the team's own label when it says more than the kind, else the workout title. */
export function sessionTitle(event: LeaderScheduleEvent) {
  const label = event.label?.trim();
  if (event.kind === "practice" || event.kind === "game") {
    return label && !genericLabel[event.kind].test(label) ? label : kindLabel(event);
  }
  return event.workouts?.[0]?.title.trim() || kindLabel(event);
}

/** One-line month chips keep the first part of a long " · " title. */
export function chipTitle(event: LeaderScheduleEvent) {
  const title = sessionTitle(event);
  return title.length > 24 && title.includes(" · ") ? title.split(" · ")[0] : title;
}

export const minutesOf = (event: LeaderScheduleEvent) => event.workouts?.[0]?.minutes ?? null;
export const plural = (count: number, one: string, many = one + "s") => count + " " + (count === 1 ? one : many);

/** "4 of 15" when the team's size is known and covers the count, else "4". */
export function playerShare(event: LeaderScheduleEvent) {
  const count = event.playerCount ?? 0;
  return event.rosterCount !== undefined && event.rosterCount >= count ? count + " of " + event.rosterCount : String(count);
}
/** "4 of 15 players", "1 player". */
export function playersText(event: LeaderScheduleEvent) {
  const total = event.rosterCount !== undefined && event.rosterCount >= (event.playerCount ?? 0) ? event.rosterCount : event.playerCount ?? 0;
  return playerShare(event) + " " + (total === 1 ? "player" : "players");
}

/** Second line of a tall chip: time, or minutes and players. */
export function sessionMeta(event: LeaderScheduleEvent) {
  const time = timeRange(event);
  if (categoryOf(event) === "team") return time ?? "Time not set";
  const minutes = minutesOf(event);
  const parts = [isPlanned(event) ? "Planned" : null, time, minutes ? minutes + " min" : null,
    event.playerCount ? playersText(event) : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : kindLabel(event);
}

function dateWords(event: LeaderScheduleEvent, weekStart: string, start: boolean) {
  if (event.date === null) return (start ? "Any" : "any") + " day, week of " + monthDay(weekStart);
  return (event.timing === "windowOpen" ? (start ? "From " : "from ") : "") + longDay(event.date);
}
export const sessionDate = (event: LeaderScheduleEvent, weekStart: string) => dateWords(event, weekStart, true);

/** A chip's first line: "Game" for games, the start time on month chips, then the title. */
export function chipWords(event: LeaderScheduleEvent, tall: boolean, fullTitle = tall) {
  const title = fullTitle ? sessionTitle(event) : chipTitle(event);
  const game = event.kind === "game";
  return [game ? "Game" : "", !tall && event.startTime ? clock(event.startTime) : "", game && title === "Game" ? "" : title].filter(Boolean);
}

/**
 * Accessible name: the chip's visible words first, so it can be activated by what it shows (WCAG 2.5.3),
 * then team or PoseTek and the date, so nothing depends on colour. A month chip's short title is the
 * start of its full title, which the name keeps.
 */
export function sessionName(event: LeaderScheduleEvent, weekStart: string, tall: boolean) {
  return [chipWords(event, tall, true).join(" "), tall ? sessionMeta(event) : "", categoryOf(event) === "team" ? "Team" : "PoseTek",
    !tall && isPlanned(event) ? "planned" : "", dateWords(event, weekStart, false)].filter(Boolean).join(", ");
}

/** The team to show: the address's team while the list is unknown or when it is on the list, else the first team. */
export function shownTeam(requested: string | null, teams: readonly { id: string }[] | null) {
  if (!teams) return requested;
  return requested && teams.some(team => team.id === requested) ? requested : teams[0]?.id ?? null;
}

// Team first, then delivered third days, other program work and planned work; by time within each.
const rank = (event: LeaderScheduleEvent) => categoryOf(event) === "team" ? 0 : isPlanned(event) ? 3 : event.kind === "thirdDay" ? 1 : 2;
export function orderSessions(events: readonly LeaderScheduleEvent[]) {
  return [...events].sort((a, b) => rank(a) - rank(b) || (a.startTime ?? "24:00").localeCompare(b.startTime ?? "24:00")
    || sessionTitle(a).localeCompare(sessionTitle(b)));
}

/** A delivered PoseTek session carries its team's size, so it can read "4 of 15 players". */
function withTeamSize(event: LeaderScheduleEvent, rosterCount: number | undefined): LeaderScheduleEvent {
  const { rosterCount: _ignored, ...own } = event;
  return rosterCount !== undefined && categoryOf(event) === "posetek" && event.playerCount !== null ? { ...own, rosterCount }
    : _ignored === undefined ? event : own;
}

export function calendarWeek(weekStart: string,
  team: Pick<LeaderScheduleTeam, "events" | "practiceNotes" | "calendarStatus" | "rosterCount"> | null | undefined): CalendarWeek {
  const events = (team?.events ?? []).map(event => withTeamSize(event, team?.rosterCount));
  return {
    weekStart,
    days: weekDates(weekStart).map(date => ({ date, sessions: orderSessions(events.filter(event => event.date === date)) })),
    anyDay: orderSessions(events.filter(event => event.date === null)),
    notes: [...new Set(team?.practiceNotes ?? [])],
    calendarStatus: team?.calendarStatus ?? null,
  };
}

const units: Record<string, [string, string]> = {
  reps: ["rep", "reps"], seconds: ["second", "seconds"], minutes: ["min", "min"], m: ["m", "m"], meters: ["m", "m"],
};
/** "3 × 10 reps each side", "3 × 5 min", "45 seconds"; whole minutes of seconds read as minutes ("8 min"). Empty when the block has no dose. */
export function doseText({ sets, reps, repUnit, perSide }: LeaderWorkoutBlock) {
  const unit = repUnit?.trim() || "reps";
  const [one, many] = units[unit] ?? [unit, unit];
  const wholeMinutes = unit === "seconds" && reps && reps % 60 === 0;
  const amount = wholeMinutes ? reps / 60 + " min" : reps ? reps + " " + (reps === 1 ? one : many) : "";
  const dose = amount ? (sets && sets > 1 ? sets + " × " + amount : amount) : sets ? plural(sets, "set") : "";
  return dose && perSide ? dose + " each side" : dose;
}
