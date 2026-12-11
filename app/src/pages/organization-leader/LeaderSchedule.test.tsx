import { describe, expect, it, vi } from "vitest";
import { checkLeaderSchedule, getLeaderSchedule, scheduleMonday, type LeaderSchedule, type LeaderScheduleEvent, type LeaderWorkout } from "./leaderSchedule";

const callable = vi.hoisted(() => vi.fn(async (_scope: unknown) => ({ data: null })));
vi.mock("../../lib/firebase", () => ({ cloud: { httpsCallable: () => callable } }));
vi.mock("../../lib/organization-data", () => ({ clubCall: vi.fn() }));

const monday = "2026-12-28";
const scope = { organizationId: "club-a", weekStart: monday, teamId: null };
const practice: LeaderScheduleEvent = { date: monday, kind: "practice", source: "dated", timezone: "America/Los_Angeles",
  startTime: "18:00", endTime: "19:30", playerCount: null, field: "Field 4", fieldSource: "reviewedPlan", label: "Training", shared: true };
const thirdDay: LeaderScheduleEvent = { date: "2027-01-03", kind: "thirdDay", source: "assigned", timezone: "America/New_York",
  startTime: null, endTime: null, playerCount: 9, trainingType: "assigned" };
const data: LeaderSchedule = { ...scope, teams: [
  { id: "a", name: "Academy Green", coaches: ["Coach A"], calendarStatus: "available", trainingStatus: "available",
    practiceNotes: ["Fields subject to review."], events: [practice, { ...practice, date: "2026-12-29", source: "reviewedPlan", startTime: null, endTime: null }, thirdDay] },
  { id: "b", name: "Academy White", coaches: [], calendarStatus: "partial", trainingStatus: "notSet",
    practiceNotes: ["Fields subject to review."], events: [{ ...thirdDay, date: null, kind: "programTraining", trainingType: "homework" }] },
] };
const withEvents = (...events: LeaderScheduleEvent[]): LeaderSchedule => ({ ...data, teams: [{ ...data.teams[0], events }] });
const workout: LeaderWorkout = { title: "Third day · Ball work, speed & jumps", minutes: 25, intent: "Quick feet before speed.", playerCount: 9,
  blocks: [{ name: "Toe taps", sets: 3, reps: 30, repUnit: "seconds", perSide: false }, { name: "Single-leg hops", sets: 3, reps: 6, repUnit: "reps", perSide: true }] };

describe("organization leader schedule", () => {
  it("jumps from any season date to Monday and keeps both ends of each ISO week representable", () => {
    expect(scheduleMonday("2027-02-11")).toBe("2027-02-08");
    expect(scheduleMonday("2027-01-03")).toBe("2026-12-28");
    expect(scheduleMonday("0001-01-07")).toBe("0001-01-01");
    expect(scheduleMonday("9999-12-26")).toBe("9999-12-20");
    for (const invalid of ["9999-12-27", "0000-12-31", "2027-02-29", ""]) expect(scheduleMonday(invalid)).toBeNull();
  });

  it("accepts a Monday to Sunday week across years, including a flexible program assignment", () => {
    expect(checkLeaderSchedule(data, scope)).toBe(data);
    expect(checkLeaderSchedule({ ...data, teamId: "b", teams: [data.teams[1]] }, { ...scope, teamId: "b" }).teams).toHaveLength(1);
  });

  it("rejects stale weeks, other organizations, extra teams and out-of-week events", () => {
    expect(() => checkLeaderSchedule(data, { ...scope, organizationId: "club-b" })).toThrow();
    expect(() => checkLeaderSchedule(data, { ...scope, weekStart: "2027-01-04" })).toThrow();
    expect(() => checkLeaderSchedule({ ...data, teamId: "b" }, { ...scope, teamId: "b" })).toThrow();
    expect(() => checkLeaderSchedule({ ...data, teamId: "b", teams: [] }, { ...scope, teamId: "b" })).toThrow();
    expect(() => checkLeaderSchedule({ ...data, teamId: "a", teams: [data.teams[1]] }, { ...scope, teamId: "a" })).toThrow();
    for (const event of [{ ...practice, date: "2027-01-04" }, { ...practice, date: null }, { ...thirdDay, source: "dated" },
      { ...practice, startTime: "26:00" }, { ...thirdDay, playerCount: -1 }]) {
      expect(() => checkLeaderSchedule(withEvents(event as LeaderScheduleEvent), scope)).toThrow();
    }
  });

  it("sends only the requested scope, asks for every planned session and preserves the explicit Admin preview context", async () => {
    await getLeaderSchedule(scope, false);
    expect(callable).toHaveBeenLastCalledWith({ organizationId: "club-a", weekStart: monday, plannedSessions: "all" });
    await getLeaderSchedule({ ...scope, teamId: "a" }, true);
    expect(callable).toHaveBeenLastCalledWith({ organizationId: "club-a", weekStart: monday, plannedSessions: "all", teamId: "a", adminPreview: true });
  });

  it("accepts every planned session by date without player counts, third day or not, and rejects any other planned shape", () => {
    const planned: LeaderScheduleEvent = { ...thirdDay, source: "programPlan", playerCount: null };
    const circuit: LeaderScheduleEvent = { ...planned, kind: "programTraining", date: "2027-01-01" };
    const schedule: LeaderSchedule = { ...data, teams: [{ ...data.teams[0], events: [thirdDay] }, { ...data.teams[1], trainingStatus: "planned", events: [planned, circuit] }] };
    expect(checkLeaderSchedule(schedule, scope)).toBe(schedule);
    for (const wrong of [{ ...planned, date: null }, { ...planned, playerCount: 5 }, { ...circuit, playerCount: 0 }, { ...practice, source: "programPlan" },
      { ...circuit, kind: "recovery" }]) {
      expect(() => checkLeaderSchedule(withEvents(wrong as LeaderScheduleEvent), scope)).toThrow();
    }
  });

  it("keeps a team's optional size and drops an unreadable one without failing the schedule", () => {
    const sized: LeaderSchedule = { ...data, teams: [{ ...data.teams[0], rosterCount: 15 }, { ...data.teams[1], rosterCount: 0 }] };
    expect(checkLeaderSchedule(sized, scope)).toBe(sized);
    for (const wrong of [-1, 1.5, "15", null]) {
      const checked = checkLeaderSchedule({ ...data, teams: [{ ...data.teams[0], rosterCount: wrong as unknown as number }, data.teams[1]] }, scope);
      expect(Object.hasOwn(checked.teams[0], "rosterCount")).toBe(false);
      expect(checked.teams[0].events).toEqual(data.teams[0].events);
    }
  });

  it("accepts a flexible window only on a dated, delivered PoseTek session", () => {
    const window: LeaderScheduleEvent = { ...thirdDay, timing: "windowOpen", playerCount: 2 };
    expect(checkLeaderSchedule(withEvents(thirdDay, window), scope).teams[0].events).toHaveLength(2);
    for (const wrong of [{ ...window, date: null }, { ...window, source: "programPlan", playerCount: null }, { ...practice, timing: "windowOpen" }]) {
      expect(() => checkLeaderSchedule(withEvents(wrong as LeaderScheduleEvent), scope)).toThrow();
    }
  });

  it("accepts the optional workouts on PoseTek sessions, and schedules from before they existed", () => {
    const planned: LeaderScheduleEvent = { ...thirdDay, source: "programPlan", playerCount: null,
      workouts: [{ ...workout, playerCount: null, intent: null, minutes: null, blocks: [] }] };
    const individual: LeaderScheduleEvent = { ...thirdDay, workouts: [workout, { ...workout, title: "Recovery · quads and ankles", playerCount: 2, intent: "" },
      ...Array.from({ length: 6 }, (_, index) => ({ ...workout, title: "Build " + index, playerCount: 1 }))] };
    const homework: LeaderScheduleEvent = { ...thirdDay, date: null, kind: "programTraining", trainingType: "homework",
      workouts: [{ ...workout, blocks: Array.from({ length: 40 }, (_, index) => ({ name: "Block " + index, sets: null, reps: 480, repUnit: null, perSide: false })) }] };
    const schedule = withEvents(practice, thirdDay, planned, individual, homework);
    expect(checkLeaderSchedule(schedule, scope)).toBe(schedule);
  });

  it("keeps every session when one session's workouts are malformed, without those workouts", () => {
    const block = workout.blocks[0];
    const wrongWorkouts: unknown[] = [
      [], Array.from({ length: 9 }, () => workout), "Ball work", [null], null,
      [{ ...workout, title: "" }], [{ ...workout, title: "x".repeat(151) }], [{ ...workout, title: 3 }],
      [{ ...workout, minutes: 0 }], [{ ...workout, minutes: 2.5 }], [{ ...workout, minutes: "25" }],
      [{ ...workout, intent: "x".repeat(401) }], [{ ...workout, intent: undefined }],
      [{ ...workout, playerCount: -1 }], [{ ...workout, playerCount: 1.5 }],
      [{ ...workout, blocks: undefined }], [{ ...workout, blocks: Array.from({ length: 41 }, () => block) }],
      [{ ...workout, blocks: [{ ...block, name: "" }] }], [{ ...workout, blocks: [{ ...block, name: "x".repeat(151) }] }],
      [{ ...workout, blocks: [{ ...block, sets: -1 }] }], [{ ...workout, blocks: [{ ...block, reps: "10" }] }],
      [{ ...workout, blocks: [{ ...block, repUnit: 4 }] }], [{ ...workout, blocks: [{ ...block, perSide: "yes" }] }],
    ];
    const good: LeaderScheduleEvent = { ...thirdDay, date: "2026-12-30", workouts: [workout] };
    for (const workouts of wrongWorkouts) {
      const sent: LeaderSchedule = { ...data, teams: [{ ...data.teams[0], events: [practice, { ...thirdDay, workouts } as LeaderScheduleEvent, good] }, data.teams[1]] };
      const checked = checkLeaderSchedule(sent, scope);
      const events = checked.teams[0].events;
      expect(events).toEqual([practice, thirdDay, good]);
      expect(events[1]).not.toHaveProperty("workouts");
      expect(events[0]).toBe(practice);
      expect(events[2]).toBe(good);
      expect(checked.teams[1]).toBe(data.teams[1]);
      expect(sent.teams[0].events[1]).toHaveProperty("workouts");
    }
    // Planned sessions name no players, and team calendar entries never carry a workout.
    const planned: LeaderScheduleEvent = { ...thirdDay, source: "programPlan", playerCount: null };
    const game: LeaderScheduleEvent = { ...practice, kind: "game" };
    const cases: [LeaderScheduleEvent, LeaderScheduleEvent][] = [[{ ...planned, workouts: [workout] }, planned],
      [{ ...practice, workouts: [workout] }, practice], [{ ...game, workouts: [workout] }, game]];
    for (const [event, kept] of cases) expect(checkLeaderSchedule(withEvents(event), scope).teams[0].events).toEqual([kept]);
  });

  it("stays strict about everything else in a session that also has malformed workouts", () => {
    for (const event of [{ ...thirdDay, source: "dated" }, { ...thirdDay, playerCount: -1 }, { ...thirdDay, date: "2027-01-04" }]) {
      expect(() => checkLeaderSchedule(withEvents({ ...event, workouts: "Ball work" } as unknown as LeaderScheduleEvent), scope)).toThrow();
    }
  });

  it("accepts one content-free entry for individual or edited workouts, after the shared ones or alone", () => {
    const individual: LeaderWorkout = { title: "Individual session", minutes: 12, intent: null, playerCount: 3, blocks: [] };
    const schedule = withEvents({ ...thirdDay, playerCount: 12, workouts: [workout, individual] },
      { ...thirdDay, date: "2026-12-30", playerCount: 3, workouts: [individual] },
      { ...thirdDay, date: "2026-12-31", kind: "programTraining", playerCount: 2, workouts: [{ ...individual, minutes: null, playerCount: 2 }] });
    expect(checkLeaderSchedule(schedule, scope)).toBe(schedule);
  });
});
