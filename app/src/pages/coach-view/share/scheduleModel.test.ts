import { describe, expect, it } from "vitest";
import { activeProgram, addDays, calendarEvents, mondayOf, playerSchedule, scheduleDate, type ScheduleDoc } from "./scheduleModel";

const zone = "America/Los_Angeles";
const week = "2026-11-02";
const now = new Date("2026-11-04T10:00:00-08:00");
const marker = { schemaVersion: 1, programId: "fall", state: "active", timezone: zone, startsOn: week, endsOn: "2026-11-30" };
const program = {
  programId: "fall", weekStart: week, assignmentId: "fall-tech.1", deliveryRev: 1, delivery: "assigned",
  state: "active", assignedDate: "2026-11-03", windowStart: "2026-11-03T13:00:00-08:00", windowEnd: "2026-11-06T00:00:00-08:00",
};
const workout: ScheduleDoc = {
  id: "work-r1", data: { title: "Ball control", status: "ready", revision: 1, planId: "standalone", estimatedMinutes: 15, program },
};
const log: ScheduleDoc = {
  id: workout.id, data: {
    schemaVersion: 2, source: "adhoc", planId: "standalone", workoutId: workout.id, endReason: "completed",
    startedAt: { toMillis: () => Date.parse(program.windowStart) }, endedAt: "2026-11-03T13:20:00-08:00",
    program: { ...program, executionId: "12345678-0000-0000-0000-000000000000" },
  },
};
const sessions = (work: ScheduleDoc[], logs: ScheduleDoc[] | null = [], at: Date = now) =>
  playerSchedule(marker, work, logs, week, at).sessions;
const withProgram = (changes: Record<string, unknown>, top: Record<string, unknown> = {}): ScheduleDoc =>
  ({ id: workout.id, data: { ...workout.data, ...top, program: { ...program, ...changes } } });

describe("the coach's team-program week", () => {
  it("uses local calendar dates and Monday boundaries through DST", () => {
    expect(scheduleDate(new Date("2026-11-02T07:30:00Z"), zone)).toBe("2026-11-01");
    expect(scheduleDate(new Date("2026-11-02T08:00:00Z"), zone)).toBe(week);
    expect(mondayOf("2026-11-01")).toBe("2026-10-26");
    expect(addDays("2026-10-26", 7)).toBe(week);
    expect(mondayOf("2026-02-30")).toBe("");
    expect(scheduleDate(now, "Invalid/Timezone")).toBe("");
  });

  it("separates absent, ended, and malformed enrollments from an active program", () => {
    expect(activeProgram(marker, new Date(week + "T00:00:00-08:00")).status).toBe("active");
    expect(activeProgram(marker, new Date(marker.endsOn + "T00:00:00-08:00")).status).toBe("no-program");
    expect(activeProgram(marker, new Date(week + "T07:59:59Z")).status).toBe("no-program");
    expect(activeProgram(undefined, now).status).toBe("no-program");
    expect(activeProgram({ ...marker, state: "ended" }, now).status).toBe("no-program");
    expect(activeProgram({ ...marker, schemaVersion: 2 }, now).status).toBe("unavailable");
    expect(activeProgram({ ...marker, timezone: "Invalid/Timezone" }, now).status).toBe("unavailable");
    expect(activeProgram({ ...marker, endsOn: week }, now).status).toBe("unavailable");
  });

  it("keeps competitions and training in date and start-time order, with untimed events last", () => {
    const day = (kind: string, title: string, startTime: string | null, date = week) => ({ kind, title, startTime, date, home: null });
    const source = [day("game", "@ United", null), day("training", "Practice", "16:30"),
      day("tournament", "Cup", "07:30"), day("scrimmage", "Scrimmage", null, "2026-11-03"),
      day("rest", "Rest", null), day("travel", "Bus", null), day("game", "Next week", null, "2026-11-09")];
    expect(calendarEvents(source, week).map(e => [e.title, e.kind, e.startTime])).toEqual([
      ["Cup", "game", "07:30"], ["Practice", "training", "16:30"], ["@ United", "game", null], ["Scrimmage", "game", null],
    ]);
  });

  it("shows entries from the calendar callable even when staff left the event title blank", () => {
    const kinds = ["training", "game", "tournament", "scrimmage"];
    const untitled = kinds.map(kind => ({ date: week, kind, title: null, startTime: null, endTime: null }));
    expect(calendarEvents(untitled, week).map(e => e.title)).toEqual(["Training", "Game", "Tournament", "Scrimmage"]);
  });

  it("calculates upcoming, due, carried and missed against the session's own half-open window", () => {
    expect(sessions([workout], [], new Date("2026-11-03T12:59:59-08:00"))[0].status).toBe("upcoming");
    expect(sessions([workout], [], new Date(program.windowStart))[0].status).toBe("due");
    expect(sessions([workout])[0]).toMatchObject({ date: "2026-11-04", assignedDate: "2026-11-03", status: "carried", minutes: 15 });
    expect(sessions([workout], [], new Date(program.windowEnd))[0]).toMatchObject({ date: "2026-11-03", status: "missed" });
    expect(sessions([workout], null)[0].status).toBe("unconfirmed");
    const anyDay = withProgram({ assignedDate: null, windowStart: "2026-11-04T01:00:00Z" }, { estimatedMinutes: undefined });
    expect(sessions([anyDay])[0]).toMatchObject({ date: "2026-11-03", status: "due", minutes: null });
  });

  it("deduplicates by delivery revision then document revision before applying status or dates", () => {
    const olderEdit = withProgram({ deliveryRev: 1 }, { revision: 6, title: "Older delivery" });
    const newDelivery = withProgram({ deliveryRev: 2 }, { title: "Current delivery" });
    const newEdit = withProgram({ deliveryRev: 2 }, { revision: 3, title: "Final edit" });
    const foreign = withProgram({ programId: "other" });
    const personal = withProgram({}, { planId: "personal" });
    expect(sessions([olderEdit, newEdit, foreign, personal, newDelivery], [log]).map(s => [s.title, s.status]))
      .toEqual([["Final edit", "carried"]]);
    const withdrawn = withProgram({ deliveryRev: 2, state: "withdrawn" }, { status: "replaced", revision: 4 });
    expect(sessions([withdrawn, olderEdit, newEdit], [log])).toEqual([]);
    const invalid = withProgram({ deliveryRev: 3, windowEnd: "invalid" });
    expect(playerSchedule(marker, [olderEdit, invalid], [], week, now)).toEqual({ status: "unavailable", sessions: [] });
  });

  it("shows a matching receipt before hiding a stopped delivery and credits only the original date", () => {
    const replaced = withProgram({ state: "replaced" }, { status: "replaced" });
    expect(sessions([replaced], [])).toEqual([]);
    expect(sessions([replaced], [log])[0]).toMatchObject({ status: "done", date: "2026-11-03" });
  });

  it.each([
    { schemaVersion: 1 }, { source: "personal" }, { planId: "team" }, { workoutId: "elsewhere" },
    { program: { ...program, executionId: "uuid", assignmentId: "other" } },
    { program: { ...program, executionId: "uuid", programId: "other" } },
    { program: { ...program, executionId: "uuid", deliveryRev: 2 } },
    { program: { ...program, executionId: "uuid", weekStart: "2026-10-26" } },
    { program: { ...program, executionId: "uuid", delivery: "homework" } },
    { startedAt: "2026-11-03T12:59:59-08:00" },
    { startedAt: program.windowEnd, endedAt: program.windowEnd }, { endedAt: null },
    { endedAt: "2026-11-03T12:30:00-08:00" }, { endReason: "abandoned", blocks: [{ setsCompleted: 0, workSeconds: 0 }] },
  ])("ignores a receipt with missing or conflicting evidence %#", patch => {
    expect(sessions([workout], [{ ...log, data: { ...log.data, ...patch } }])[0].status).toBe("carried");
  });

  it("counts a completed execution over a partial execution in either read order", () => {
    const replayId = workout.id + "_x12345678";
    const partial = { id: replayId, data: { ...log.data, workoutId: replayId, endReason: "endedEarly" } };
    for (const receipts of [[partial, log], [log, partial]]) {
      expect(sessions([workout], receipts)[0].status).toBe("done");
    }
  });

  it("matches the second-device ID exactly and recognizes actual work on abandoned executions", () => {
    const replayId = workout.id + "_x12345678";
    for (const [id, state] of [[replayId, "endedEarly"], [replayId + "9", "carried"], ["different", "carried"]]) {
      expect(sessions([workout], [{ id, data: { ...log.data, workoutId: id, endReason: "endedEarly" } }])[0].status).toBe(state);
    }
    for (const block of [{ setsCompleted: 1 }, { workSeconds: 1 }]) {
      expect(sessions([workout], [{ ...log, data: { ...log.data, endReason: "abandoned", blocks: [block] } }])[0].status).toBe("endedEarly");
    }
  });

  it("keeps weekly homework off the daily grid and requires a covered homework execution", () => {
    const hw = { assignmentId: "hw-01", assignedDate: null, delivery: "homework" };
    const list = withProgram(hw, { status: "list" });
    const credit = { ...program, ...hw, executionId: "12345678-abcd", homework: { covered: true } };
    const receipt = { id: "homework_first", data: { ...log.data, workoutId: "homework_first", program: credit } };
    expect(sessions([list], [receipt])[0]).toMatchObject({ date: null, weekStart: week, status: "done" });
    expect(sessions([list], [{ ...receipt, data: { ...receipt.data, program: { ...credit, homework: { covered: false } } } }])[0].status).toBe("due");
    expect(sessions([list], [{ id: workout.id, data: { ...receipt.data, workoutId: workout.id } }])[0].status).toBe("due");
    expect(playerSchedule(marker, [list], [], addDays(week, 7), now).sessions).toEqual([]);
    const withdrawn = withProgram({ ...hw, state: "withdrawn" }, { status: "replaced" });
    expect(playerSchedule(marker, [withdrawn], [], week, now)).toEqual({ status: "active", sessions: [] });
  });
});
