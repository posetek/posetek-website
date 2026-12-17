import type firebase from "firebase/compat/app";
import { db } from "../../lib/firebase";
import { clubCall, getClubContext, type ClubContext } from "../../lib/organization-data";
import { activeProgram, addDays, type ScheduleDoc } from "./share/scheduleModel";

type Calendar = { teamId: string | null; timezone: string | null; events: unknown[] };
type Current = () => boolean;

function unavailable() {
  return Object.assign(new Error("This schedule is unavailable for this team."), { code: "permission-denied" });
}

export async function verifyScheduleGrant(organizationId: string, teamId: string, current: Current, deny: () => void) {
  if (!current()) return null;
  try {
    const { teams } = await clubCall<{ teams: { organizationId: string; id: string }[] }>(
      "getCoachReportTeams", { organizationId },
    );
    if (!current()) return null;
    if (!teams.some(team => team.organizationId === organizationId && team.id === teamId)) throw unavailable();
    return true;
  } catch (error) {
    if (!current()) return null;
    const code = (error as { code?: string })?.code?.split("/").pop();
    if (code === "permission-denied" || code === "unauthenticated") deny();
    throw error;
  }
}

// One athlete identifies the team to the callable. Its four-week answer is shared
// by every player in the open dialog, including adjacent weeks and in-flight reads.
export function teamCalendarReader(teamId: string, rosterPlayerId?: string) {
  let range: { from: string; to: string; answer: Promise<Calendar>; revision: number } | undefined;
  return (week: string, revision: number): Promise<Calendar> => {
    if (!rosterPlayerId) return Promise.resolve({ teamId: null, timezone: null, events: [] });
    if (range && range.revision === revision && range.from <= week && addDays(week, 7) <= range.to) return range.answer;
    const from = addDays(week, -7), to = addDays(week, 21);
    const answer = clubCall<Calendar>("getTeamCalendarEvents", { playerId: rosterPlayerId, from, to }).then(data => {
      if (!data || !Array.isArray(data.events) || (data.teamId !== teamId && !(data.teamId === null && data.events.length === 0))) {
        throw unavailable();
      }
      return data;
    });
    range = { from, to, answer, revision };
    void answer.catch(() => { if (range?.answer === answer) range = undefined; });
    return answer;
  };
}

export async function readScheduleMarker(organizationId: string, teamId: string, playerId: string) {
  if (!playerId || playerId.startsWith("tpa_") || playerId.includes("/")) throw unavailable();
  const player = await db.collection("players").doc(playerId).get({ source: "server" });
  const profile = player.data();
  if (!profile || profile.programStandIn || profile.organizationId !== organizationId || profile.teamId !== teamId) {
    throw Object.assign(new Error("Player is outside this schedule roster."), { code: "schedule/outside-roster" });
  }
  return { marker: profile.teamProgram as unknown };
}

async function weekDocuments(query: firebase.firestore.Query, current: Current): Promise<ScheduleDoc[]> {
  const rows: ScheduleDoc[] = [];
  const page = query.limit(60);
  let next = page;
  while (current()) {
    const result = await next.get({ source: "server" });
    if (!current()) break;
    for (const doc of result.docs) rows.push({ id: doc.id, data: doc.data() });
    if (result.size < 60) break;
    next = page.startAfter(result.docs[result.size - 1]);
  }
  return rows;
}

export async function readPlayerWeek(playerId: string, programId: string, weekStart: string | readonly string[], current: Current) {
  const player = db.collection("players").doc(playerId);
  // The planner caps carry windows at the end of the original program week.
  // A displayed month needs only 4–6 exact program weeks, never the full player history.
  const weeks = typeof weekStart === "string" ? [weekStart] : weekStart;
  if (!weeks.length || weeks.length > 6) throw unavailable();
  async function read(path: "plannedWorkouts" | "workoutLogs") {
    const base = player.collection(path).where("planId", "==", "standalone").where("program.programId", "==", programId);
    const query = path === "workoutLogs" ? base.where("source", "==", "adhoc") : base;
    if (weeks.length > 1) {
      try {
        return await weekDocuments(query.where("program.weekStart", "in", weeks), current);
      } catch (error) {
        // Older installations can lack a compound index for "in". Only then fall back
        // to the original, indexed single-week queries, still under the roster batch limit.
        if ((error as { code?: string }).code !== "failed-precondition") throw error;
      }
    }
    const rows: ScheduleDoc[] = [];
    for (const start of weeks) {
      if (!current()) break;
      rows.push(...await weekDocuments(query.where("program.weekStart", "==", start), current));
    }
    return rows;
  }
  const workouts = await read("plannedWorkouts");
  if (!current()) return { workouts, logs: [] };
  try {
    const logs = await read("workoutLogs");
    return { workouts, logs };
  } catch {
    // The team's report grant can allow work while the receipt read is refused.
    // Preserve the assignment, but never translate an unreadable log to "missed".
    return { workouts, logs: null };
  }
}

// A phone can upload a valid offline receipt after the delivery document is gone.
// An unlinked receipt cannot supply the training title, due date or team completion count.
export function hasUnlinkedReceipt(workouts: ScheduleDoc[], logs: ScheduleDoc[]): boolean {
  const assignment = (doc: ScheduleDoc) => (doc.data.program as { assignmentId?: unknown } | null)?.assignmentId;
  const deliveries = new Set(workouts.map(assignment));
  return logs.some(log => {
    const id = assignment(log);
    return typeof id === "string" && id.length > 0 && log.data.schemaVersion === 2 &&
      log.data.workoutId === log.id && !deliveries.has(id);
  });
}

export type RosterPlayer = { id: string; name: string };
type RosterProfile = RosterPlayer & ({ kind: "ready"; marker: unknown } | { kind: "unavailable" });
export type RosterWeekRead = RosterPlayer & (
  | { kind: "unavailable" }
  | { kind: "ready"; marker: unknown; workouts: ScheduleDoc[]; logs: ScheduleDoc[] | null }
);

export function scheduleRoster(context: ClubContext, organizationId: string, teamId: string): RosterPlayer[] {
  const team = context.teams.find(t => t.organizationId === organizationId && t.id === teamId);
  if (context.role !== "coach" || context.organization?.id !== organizationId || !team) throw unavailable();
  const members = new Set(team.playerIds);
  return context.players.flatMap(player => {
    if (player.teamId !== teamId || player.organizationId !== organizationId || !members.delete(player.id)
      || !player.id || player.id.startsWith("tpa_") || player.id.includes("/")) return [];
    return [{ id: player.id, name: [player.firstName, player.lastName].filter(Boolean).join(" ") || "Unnamed player" }];
  }).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

async function readInBatches<T, R>(items: readonly T[], current: Current, read: (item: T) => Promise<R>): Promise<R[]> {
  const result: R[] = [];
  let next = 0;
  async function worker() {
    while (current() && next < items.length) {
      const index = next++;
      result[index] = await read(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, worker));
  return current() ? result : [];
}

export async function readRosterProfiles(organizationId: string, teamId: string, current: Current): Promise<RosterProfile[]> {
  const players = scheduleRoster(await getClubContext(organizationId), organizationId, teamId);
  const rows = await readInBatches(players, current, async (player): Promise<RosterProfile | null> => {
    try {
      const { marker } = await readScheduleMarker(organizationId, teamId, player.id);
      return { ...player, kind: "ready", marker };
    } catch (error) {
      if ((error as { code?: string })?.code === "schedule/outside-roster") return null;
      return { ...player, kind: "unavailable" };
    }
  });
  return rows.filter(row => row !== null);
}

export async function readRosterWeek(
  players: readonly RosterProfile[], weekStart: string | readonly string[], now: Date, current: Current,
): Promise<RosterWeekRead[]> {
  return readInBatches(players, current, async (player): Promise<RosterWeekRead> => {
    if (player.kind === "unavailable") return player;
    try {
      const program = activeProgram(player.marker, now);
      const work = program.status === "active"
        ? await readPlayerWeek(player.id, program.programId, weekStart, current)
        : { workouts: [], logs: [] };
      return { ...player, ...work };
    } catch {
      return { id: player.id, name: player.name, kind: "unavailable" };
    }
  });
}
