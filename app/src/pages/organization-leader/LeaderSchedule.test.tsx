import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ScheduleWeek } from "./LeaderScheduleBoard";
import { checkLeaderSchedule, getLeaderSchedule, scheduleMonday, type LeaderSchedule, type LeaderScheduleEvent } from "./leaderSchedule";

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
const render = (schedule = data) => renderToStaticMarkup(<ScheduleWeek schedule={schedule} today={monday} day={null} onDayChange={() => {}}/>);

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
    for (const event of [{ ...practice, date: "2027-01-04" }, { ...practice, date: null }, { ...thirdDay, source: "dated" },
      { ...practice, startTime: "26:00" }, { ...thirdDay, playerCount: -1 }]) {
      expect(() => checkLeaderSchedule({ ...data, teams: [{ ...data.teams[0], events: [event as LeaderScheduleEvent] }] }, scope)).toThrow();
    }
  });

  it("sends only the requested scope and preserves the explicit Admin preview context", async () => {
    await getLeaderSchedule(scope, false);
    expect(callable).toHaveBeenLastCalledWith({ organizationId: "club-a", weekStart: monday });
    await getLeaderSchedule({ ...scope, teamId: "a" }, true);
    expect(callable).toHaveBeenLastCalledWith({ organizationId: "club-a", weekStart: monday, teamId: "a", adminPreview: true });
  });

  it("focuses the same weekday of each week across a year boundary, including empty days", () => {
    const renderDay = (schedule: LeaderSchedule) => renderToStaticMarkup(<ScheduleWeek schedule={schedule} today={monday} day="tue" onDayChange={() => {}}/>);
    const first = renderDay(data);
    expect(first).toContain("Tuesday, Dec 29");
    expect(first).toMatch(/aria-pressed="true" aria-label="Tuesday, Dec 29/);
    expect(first).not.toContain("<h3>Monday, Dec 28</h3>");
    const next = renderDay({ ...data, weekStart: "2027-01-04", teams: [] });
    expect(next).toMatch(/aria-pressed="true" aria-label="Tuesday, Jan 5/);
    expect(next).toContain("No published sessions for this day.");
  });

  it("renders dates, coaches, projected practices, fields, local times and assignment coverage", () => {
    const html = render();
    for (const label of ["Weekly schedule", "Coach A", "Planning estimate", "Time not set", "Field 4", "From practice plan", "Shared field", "6:00 PM – 7:30 PM",
      "Los Angeles time", "New York time", "9 players assigned", "Today, Monday, Dec 28", "Sunday, Jan 3",
      "Any day this week", "Program homework", "Third-day training", "Third-day training has not been designated for 1 team",
      "Schedule sources by team", "Coach assignment unavailable", "Partially available"]) expect(html).toContain(label);
    expect(html.match(/Fields subject to review\./g)).toHaveLength(1);
    expect(html).toMatch(/data-kind="thirdDay"><strong>1<\/strong> third-day session/);
    expect(html).toMatch(/data-kind="programTraining"><strong>1<\/strong> program session/);
  });

  it("reports planned third days by team and date separately from confirmed player assignments", () => {
    const planned: LeaderScheduleEvent = { ...thirdDay, source: "programPlan", playerCount: null };
    const schedule: LeaderSchedule = { ...data, teams: [
      { ...data.teams[0], events: [thirdDay] },
      { ...data.teams[1], trainingStatus: "planned", events: [planned] },
    ] };
    expect(checkLeaderSchedule(schedule, scope)).toBe(schedule);
    const html = render(schedule);
    expect(html).toContain("2</strong> third-day sessions<span>(1 planned)</span>");
    expect(html).toContain("Planned third-day training");
    expect(html).toContain("Planned · delivery unconfirmed");
    expect(html).toContain("Player assignments unconfirmed");
    expect(html.match(/players assigned/g)).toHaveLength(1);
    expect(html).not.toContain("0 players assigned");
    for (const wrong of [{ ...planned, kind: "programTraining" }, { ...planned, date: null }, { ...planned, playerCount: 5 }]) {
      expect(() => checkLeaderSchedule({ ...data, teams: [{ ...schedule.teams[1], events: [wrong as LeaderScheduleEvent] }] }, scope)).toThrow();
    }
  });

  it("labels flexible window openings separately from fixed assignments on the same date", () => {
    const window: LeaderScheduleEvent = { ...thirdDay, timing: "windowOpen", playerCount: 2 };
    const schedule = { ...data, teams: [{ ...data.teams[0], events: [thirdDay, window] }, data.teams[1]] };
    expect(checkLeaderSchedule(schedule, scope)).toBe(schedule);
    const html = render(schedule);
    expect(html).toContain("Sunday, Jan 3, 2 sessions");
    expect(html).toContain("2</strong> third-day sessions");
    expect(html.match(/Window opens · flexible this week/g)).toHaveLength(1);
    expect(html).toMatch(/Window opens · flexible this week<\/span><span>2 players assigned/);
    expect(html).toMatch(/Any day this week.*Program homework/);
    for (const wrong of [{ ...window, date: null }, { ...window, source: "programPlan", playerCount: null }, { ...practice, timing: "windowOpen" }]) {
      expect(() => checkLeaderSchedule({ ...data, teams: [{ ...data.teams[0], events: [wrong as LeaderScheduleEvent] }] }, scope)).toThrow();
    }
  });

  it("folds a shared practice note’s long team list behind its count", () => {
    const teams = Array.from({length: 5}, (_, i) => ({...data.teams[0], id: String(i), name: "Team " + i, practiceNotes: i === 0 ? [] : ["Return in spring."]}));
    expect(render({...data, teams})).toContain('<details class="leader-schedule-note-teams"><summary>4 teams</summary>');
  });

  it("retains a team on hold, with its practice note and missing third-day status", () => {
    const html = render({ ...data, teams: [{ ...data.teams[1], practiceNotes: ["Club winter break through January 11."], events: [] }] });
    for (const label of ["Club winter break through January 11.", "No published sessions for this week.", "Academy White",
      "Third-day training has not been designated for this team", "Not set"]) expect(html).toContain(label);
    expect(html).not.toContain("0 players assigned");
  });
});
