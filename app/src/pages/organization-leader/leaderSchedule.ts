import { cloud } from "../../lib/firebase";
import { shiftDate } from "../insights/lib/expandedQuery";
import { realDay, scheduleMonday } from "../../lib/organization-leader-dates";
export { firstScheduleDay, lastScheduleDay, scheduleMonday } from "../../lib/organization-leader-dates";

type ScheduleStatus = "available" | "notSet" | "partial";
export type LeaderWorkoutBlock = {
  name: string;
  sets: number | null;
  reps: number | null;
  repUnit: string | null;
  perSide: boolean;
};
/** One distinct workout held by players on this session (C1); most players first. */
export type LeaderWorkout = {
  title: string;
  minutes: number | null;
  intent: string | null;
  playerCount: number | null;
  blocks: LeaderWorkoutBlock[];
};
export type LeaderScheduleEvent = {
  date: string | null;
  kind: "practice" | "game" | "thirdDay" | "programTraining";
  source: "dated" | "recurring" | "reviewedPlan" | "assigned" | "programPlan";
  label?: string | null;
  field?: string | null;
  fieldSource?: "reviewedPlan";
  shared?: boolean;
  trainingType?: "assigned" | "homework";
  timing?: "windowOpen";
  timezone: string;
  startTime: string | null;
  endTime: string | null;
  playerCount: number | null;
  workouts?: LeaderWorkout[];
  /** Not sent by the server: `calendarWeek` copies the team's `rosterCount` onto delivered PoseTek sessions. */
  rosterCount?: number;
};
export type LeaderScheduleTeam = {
  id: string;
  name: string;
  coaches: string[];
  calendarStatus: ScheduleStatus;
  trainingStatus: ScheduleStatus | "planned";
  practiceNotes?: string[];
  /** One-team reads of every planned session: the team's players, for "4 of 15 players". Optional. */
  rosterCount?: number;
  events: LeaderScheduleEvent[];
};
export type LeaderSchedule = {
  organizationId: string;
  teamId: string | null;
  weekStart: string;
  teams: LeaderScheduleTeam[];
};

type Scope = Pick<LeaderSchedule, "organizationId" | "teamId" | "weekStart">;
const isStatus = (value: unknown) => value === "available" || value === "notSet" || value === "partial";
const isClock = (value: unknown) => value === null || typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const isText = (value: unknown, max: number, min = 1) => typeof value === "string" && value.length >= min && value.length <= max;
const isAmount = (value: unknown) => value === null || typeof value === "number" && Number.isFinite(value) && value >= 0;
const isCount = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function validBlock(block: LeaderWorkoutBlock) {
  return !!block && typeof block === "object" && isText(block.name, 150) && isAmount(block.sets) && isAmount(block.reps)
    && (block.repUnit === null || typeof block.repUnit === "string") && typeof block.perSide === "boolean";
}

// Contract C1: 1..8 distinct workouts; planned sessions have no player counts.
function validWorkouts(workouts: unknown, planned: boolean) {
  return Array.isArray(workouts) && workouts.length >= 1 && workouts.length <= 8
    && workouts.every((workout: LeaderWorkout) => !!workout && typeof workout === "object" && isText(workout.title, 150)
      && (workout.minutes === null || isCount(workout.minutes) && workout.minutes > 0)
      && (workout.intent === null || isText(workout.intent, 400, 0))
      && (workout.playerCount === null || !planned && isCount(workout.playerCount))
      && Array.isArray(workout.blocks) && workout.blocks.length <= 40 && workout.blocks.every(validBlock));
}

function validEvent(event: LeaderScheduleEvent, first: string, last: string) {
  if (!event) return false;
  const training = event.kind === "thirdDay" || event.kind === "programTraining";
  const calendar = event.kind === "practice" || event.kind === "game";
  // Every planned session of a saved program, third day or not, until a player holds it.
  const planned = event.source === "programPlan" && training && event.date !== null && event.playerCount === null;
  const sourceMatches = training ? event.source === "assigned" || planned : calendar && ["dated", "recurring", "reviewedPlan"].includes(event.source);
  return sourceMatches
    && (event.timing === undefined || event.timing === "windowOpen" && training && event.source === "assigned" && event.date !== null)
    && (event.date === null ? training : typeof event.date === "string" && realDay(event.date) && event.date >= first && event.date <= last)
    && typeof event.timezone === "string" && event.timezone.length > 0 && isClock(event.startTime) && isClock(event.endTime)
    && (event.playerCount === null || Number.isSafeInteger(event.playerCount) && event.playerCount >= 0)
    && (event.field == null || typeof event.field === "string") && (event.label == null || typeof event.label === "string")
    && (event.shared === undefined || typeof event.shared === "boolean");
}

// `workouts` is optional: a session whose workouts cannot be read is kept without them.
function readableWorkouts(event: LeaderScheduleEvent) {
  const training = event.kind === "thirdDay" || event.kind === "programTraining";
  return event.workouts === undefined || training && validWorkouts(event.workouts, event.source === "programPlan");
}
function withoutWorkouts(event: LeaderScheduleEvent) {
  const kept = { ...event };
  delete kept.workouts;
  return kept;
}

export function checkLeaderSchedule(data: LeaderSchedule, scope: Scope) {
  if (!data || data.organizationId !== scope.organizationId || data.teamId !== scope.teamId || data.weekStart !== scope.weekStart
    || scheduleMonday(scope.weekStart) !== scope.weekStart || !Array.isArray(data.teams)) {
    throw new Error("Schedule scope unavailable");
  }
  const last = shiftDate(scope.weekStart, 6);
  const ids = new Set<string>();
  for (const team of data.teams) {
    if (!team || typeof team.id !== "string" || !team.id || ids.has(team.id) || (scope.teamId !== null && team.id !== scope.teamId)
      || typeof team.name !== "string" || !team.name || !Array.isArray(team.coaches) || !team.coaches.every(name => typeof name === "string")
      || (team.practiceNotes !== undefined && (!Array.isArray(team.practiceNotes) || !team.practiceNotes.every(note => typeof note === "string")))
      || !isStatus(team.calendarStatus) || (!isStatus(team.trainingStatus) && team.trainingStatus !== "planned")
      || !Array.isArray(team.events) || !team.events.every(event => validEvent(event, scope.weekStart, last))) {
      throw new Error("Schedule data unavailable");
    }
    ids.add(team.id);
  }
  if (scope.teamId !== null && !ids.has(scope.teamId)) throw new Error("Team schedule unavailable");
  // The optional team size never fails a schedule; an unreadable one is dropped like unreadable workouts.
  const teams = data.teams.map(team => {
    const sized = team.rosterCount === undefined || isCount(team.rosterCount);
    if (sized && team.events.every(readableWorkouts)) return team;
    const kept = { ...team, events: team.events.map(event => readableWorkouts(event) ? event : withoutWorkouts(event)) };
    if (!sized) delete kept.rosterCount;
    return kept;
  });
  return teams.every((team, index) => team === data.teams[index]) ? data : { ...data, teams };
}

export async function getLeaderSchedule(scope: Scope, adminPreview: boolean) {
  // `plannedSessions: "all"` asks for every session of a saved program (planned or delivered) and the
  // team's size; a server without it ignores the field and answers in the earlier shape, which this reader accepts.
  const result = await cloud.httpsCallable("getOrganizationLeaderSchedule", { timeout: 540_000 })({
    organizationId: scope.organizationId, weekStart: scope.weekStart, plannedSessions: "all",
    ...(scope.teamId ? { teamId: scope.teamId } : {}), ...(adminPreview ? { adminPreview: true } : {}),
  });
  return result.data as LeaderSchedule;
}
