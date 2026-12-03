import { addDays } from "../../../lib/contracts/planV3";

export { addDays };

type Fields = Record<string, unknown>;
export type ScheduleDoc = { id: string; data: Fields };
export type ScheduleEvent = {
  date: string; kind: "training" | "game"; title: string; startTime: string | null; endTime: string | null;
};
export type ScheduleSession = {
  id: string; title: string; minutes: number | null; date: string | null; weekStart: string; assignedDate?: string;
  status: "done" | "endedEarly" | "upcoming" | "missed" | "carried" | "due" | "unconfirmed";
};
export type PlayerSchedule = { status: "active" | "no-program" | "unavailable"; sessions: ScheduleSession[] };
type Program = { status: "active"; programId: string; timezone: string } | { status: "no-program" | "unavailable" };

function fields(value: unknown): Fields {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Fields : {};
}

function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = new Date(value + "T00:00:00Z");
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === value;
}

/** Empty means the date or zone could not be verified. Never substitute the device's time zone. */
export function scheduleDate(now: Date, timezone: string): string {
  if (!timezone || !Number.isFinite(now.getTime())) return "";
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    });
    const parts = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  } catch {
    return "";
  }
}

export function mondayOf(day: string): string {
  if (!validDay(day)) return "";
  const weekday = new Date(day + "T00:00:00Z").getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

export function activeProgram(marker: unknown, now: Date): Program {
  if (marker == null) return { status: "no-program" };
  const { schemaVersion, state, startsOn, endsOn, programId, timezone } = fields(marker);
  if (schemaVersion !== 1 || (state !== "active" && state !== "ended") ||
      typeof programId !== "string" || !programId || typeof timezone !== "string" ||
      !validDay(startsOn) || !validDay(endsOn) || endsOn <= startsOn) return { status: "unavailable" };
  const today = scheduleDate(now, timezone);
  if (!today) return { status: "unavailable" };
  if (state === "ended" || today < startsOn || today >= endsOn) return { status: "no-program" };
  return { status: "active", programId, timezone };
}

function clockTime(value: unknown): string | null {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
}

export function calendarEvents(events: unknown, weekStart: string): ScheduleEvent[] {
  if (!Array.isArray(events) || !validDay(weekStart)) return [];
  const weekEnd = addDays(weekStart, 7);
  const visible: ScheduleEvent[] = [];
  for (const event of events) {
    const { date, kind, title, startTime, endTime } = fields(event);
    if (!validDay(date) || date < weekStart || date >= weekEnd) continue;
    if (kind !== "training" && kind !== "game" && kind !== "tournament" && kind !== "scrimmage") continue;
    const label = typeof title === "string" && title.trim() ? title.trim() : kind[0].toUpperCase() + kind.slice(1);
    visible.push({ date, kind: kind === "training" ? "training" : "game", title: label,
      startTime: clockTime(startTime), endTime: clockTime(endTime) });
  }
  return visible.sort((a,b) => a.date.localeCompare(b.date) || (a.startTime ?? "24:00").localeCompare(b.startTime ?? "24:00"));
}

function instant(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  // Firestore returns Timestamps. The timezone-qualified ISO form is used in program windows.
  if (typeof value === "string" && validDay(value.slice(0, 10)) && /T.*(?:Z|[+-]\d\d:\d\d)$/i.test(value)) return Date.parse(value);
  const timestamp = fields(value);
  return typeof timestamp.toMillis === "function" ? timestamp.toMillis() : NaN;
}

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

type Delivery = { doc: ScheduleDoc; program: Fields; assignmentId: string; deliveryRev: number; revision: number };

function completionStatus(delivery: Delivery, logs: readonly ScheduleDoc[], opens: number, closes: number): "done" | "endedEarly" | null {
  let partial = false;
  for (const { id, data } of logs) {
    if (data.schemaVersion !== 2 || data.source !== "adhoc" || data.planId !== "standalone" || id !== data.workoutId) continue;
    const receipt = fields(data.program);
    const { program, doc } = delivery;
    if (receipt.programId !== program.programId || receipt.weekStart !== program.weekStart ||
        receipt.assignmentId !== delivery.assignmentId || receipt.deliveryRev !== delivery.deliveryRev ||
        receipt.delivery !== program.delivery || typeof receipt.executionId !== "string" || !receipt.executionId) continue;

    if (program.delivery === "homework") {
      if (!id.startsWith("homework_") || fields(receipt.homework).covered !== true) continue;
    } else if (id !== doc.id && id !== doc.id + "_x" + receipt.executionId.slice(0, 8)) continue;

    const start = instant(data.startedAt);
    const end = instant(data.endedAt);
    if (!(start >= opens && start < closes && end >= start)) continue;
    if (data.endReason === "completed") return "done";
    if (data.endReason === "endedEarly") partial = true;
    if (data.endReason === "abandoned" && Array.isArray(data.blocks) && data.blocks.some(block => {
      const { setsCompleted, workSeconds } = fields(block);
      return positiveInteger(setsCompleted) || positiveInteger(workSeconds);
    })) partial = true;
  }
  return partial ? "endedEarly" : null;
}

export function playerSchedule(marker: unknown, workouts: readonly ScheduleDoc[], logs: readonly ScheduleDoc[] | null,
  weekStart: string, now: Date): PlayerSchedule {
  const active = activeProgram(marker, now);
  if (active.status !== "active") return { status: active.status, sessions: [] };
  if (!validDay(weekStart) || mondayOf(weekStart) !== weekStart) return { status: "unavailable", sessions: [] };
  const latest = new Map<string, Delivery>();
  const invalid = new Set<string>();
  let incomplete = false;
  for (const doc of workouts) {
    const program = fields(doc.data.program);
    if (doc.data.planId !== "standalone" || program.programId !== active.programId) continue;
    const { assignmentId, deliveryRev } = program;
    const revision = doc.data.revision;
    if (typeof assignmentId !== "string" || !assignmentId || !positiveInteger(deliveryRev) || !positiveInteger(revision)) {
      if (typeof assignmentId === "string") invalid.add(assignmentId);
      incomplete = true;
      continue;
    }
    const old = latest.get(assignmentId);
    if (!old || deliveryRev > old.deliveryRev || (deliveryRev === old.deliveryRev && revision > old.revision)) {
      latest.set(assignmentId, { doc, program, assignmentId, deliveryRev, revision });
    }
  }

  const sessions: ScheduleSession[] = [];
  const today = scheduleDate(now, active.timezone);
  const weekEnd = addDays(weekStart, 7);
  for (const delivery of latest.values()) {
    const { doc, program, assignmentId } = delivery;
    if (invalid.has(assignmentId)) continue;
    const { weekStart: originalWeek, assignedDate, delivery: kind, state } = program;
    const opens = instant(program.windowStart);
    const closes = instant(program.windowEnd);
    const retired = state === "replaced" || state === "withdrawn";
    const homework = kind === "homework" && (doc.data.status === "list" || (retired && doc.data.status === "replaced"));
    const assigned = kind === "assigned" && (doc.data.status === "ready" || doc.data.status === "replaced");
    if ((!homework && !assigned) || !validDay(originalWeek) || !(closes > opens) ||
        (assignedDate != null && !validDay(assignedDate)) || typeof doc.data.title !== "string" || !doc.data.title.trim() ||
        (state !== "active" && state !== "replaced" && state !== "withdrawn")) {
      incomplete = true;
      continue;
    }
    const outcome = logs && completionStatus(delivery, logs, opens, closes);
    if (!outcome && state !== "active") continue;
    const status: ScheduleSession["status"] = outcome ?? (logs === null ? "unconfirmed" :
      now.getTime() < opens ? "upcoming" : now.getTime() >= closes ? "missed" :
      assigned && assignedDate && assignedDate < today ? "carried" : "due");
    const date = homework ? null : status === "carried" ? today : assignedDate ?? scheduleDate(new Date(opens), active.timezone);
    if (date === null ? originalWeek !== weekStart : (date < weekStart || date >= weekEnd)) continue;
    const minutes = doc.data.estimatedMinutes;
    sessions.push({ id: assignmentId, title: doc.data.title, minutes: typeof minutes === "number" && Number.isFinite(minutes) && minutes > 0 ? minutes : null,
      date, weekStart: originalWeek, status, ...(status === "carried" && assignedDate ? { assignedDate } : {}) });
  }
  sessions.sort((a,b) => (a.date ?? weekEnd).localeCompare(b.date ?? weekEnd) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  return { status: incomplete ? "unavailable" : "active", sessions };
}
