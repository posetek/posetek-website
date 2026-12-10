import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { coachWeekView, type CoachEvent, type CoachWeek } from "./coachCalendarModel";
import { SnapshotSchedule } from "./CoachSchedule";
import type { SharedTeam } from "./reportData";
import type { ScheduleSession } from "./scheduleModel";

const weekStart = "2026-12-07";
const timezone = "America/Los_Angeles";
const athlete = (name: string) => ({ name, workouts: 0, testingAttempts: 0, followUp: false });
const session: ScheduleSession = {
  weekStart, title: "Quick touches", minutes: 15, id: "a", status: "done", date: weekStart,
};
const data: CoachWeek = {
  weekStart,
  events: [{ kind: "training", title: "Club practice", date: weekStart, startTime: "18:00", endTime: "19:30" }],
  players: [
    { name: "Player A", id: "one", sessions: [session, { ...session, id: "b", status: "endedEarly" },
      { ...session, id: "c", date: null, title: "Optional strength" }] },
    { name: "Player B", id: "two", sessions: [{ ...session, minutes: 10, status: "unconfirmed" }] },
    { name: "Player C", id: "three", sessions: [], message: "No current program." },
  ],
};

describe("coach calendar", () => {
  it("counts distinct players, keeps their exact statuses and separates any-day work from practice", () => {
    const { week, status } = coachWeekView(data, "", timezone, "ready");
    expect(status).toBe("partial");
    const [practice, group]: CoachEvent[] = week.days[0].sessions;
    expect(practice).toMatchObject({ kind: "practice", startTime: "18:00", endTime: "19:30" });
    expect(group.playerCount).toBe(2);
    expect(group.workouts?.[0].minutes).toBeNull();
    expect(group.group?.members.map(row => row.work.map(item => item.status))).toEqual([["done", "endedEarly"], ["unconfirmed"]]);
    expect(week.anyDay).toMatchObject([{ trainingType: "homework", date: null, playerCount: 1 }]);
  });

  it("filters assigned work without hiding practice or exposing anyone else’s completions", () => {
    const { week, status } = coachWeekView(data, "two", timezone, "ready");
    expect(status).toBe("ready");
    expect(week.days[0].sessions).toMatchObject([{ kind: "practice" }, {
      playerCount: 1, workouts: [{ minutes: 10 }], group: { members: [{ name: "Player B" }] },
    }]);
    expect(week.anyDay).toHaveLength(0);
    expect(JSON.stringify(week)).not.toContain("Player A");
  });

  it("shows proposed sessions as unassigned review material without borrowing the roster or creating completion counts", () => {
    const proposals = [{ date: weekStart, title: "Easy touches", minutes: 15, detail: "Optional in a light week." },
      { date: "2026-12-14", title: "Outside week", minutes: null, detail: "" }];
    const week = { weekStart, events: [], players: [], proposals, notes: ["Skip extra work in match weeks."] };
    const team: SharedTeam = { team: "Boys", club: "Example", asOf: weekStart, athletes: [athlete("Player A")],
      schedule: { asOf: weekStart, timezone, weeks: [week] } };
    const html = renderToStaticMarkup(<SnapshotSchedule team={team}/>);
    expect(html).toContain("Proposed sessions");
    expect(html).toContain("Skip extra work in match weeks.");
    expect(html).toContain('data-planned="true"');
    expect(html).not.toMatch(/Outside week|Player A|No published schedule|All players|cr-schedule-assignment/);
    const [event]: CoachEvent[] = coachWeekView(week, "", timezone, "ready").week.days[0].sessions;
    expect(event.group).toBeUndefined();
    expect(event).toMatchObject({ source: "programPlan", playerCount: null, workouts: [
      { title: "Easy touches", minutes: 15, intent: "Optional in a light week.", playerCount: null },
    ] });
    expect(coachWeekView(week, "one", timezone, "ready").week.days[0].sessions).toEqual([]);
  });

  it("renders only matching published players and never offers the leader team chooser or live feedback offline", () => {
    const team: SharedTeam = { team: "Boys", club: "Example", asOf: weekStart, athletes: [athlete("Player A"), athlete("Player B")],
      schedule: { asOf: weekStart, timezone, weeks: [{ weekStart, events: [...data.events], players: [
        { playerName: "Player A", sessions: [session] },
        { playerName: "Wrong player", sessions: [{ ...session, title: "Unmatched assignment" }] },
      ] }] } };
    const html = renderToStaticMarkup(<SnapshotSchedule team={team}/>);
    expect(html).toContain("December 2026");
    expect(html).toContain("Quick touches");
    expect(html).toContain("No published schedule for this player.");
    expect(html).toContain('data-status="unpublished"');
    expect(html).not.toMatch(/Wrong player|Unmatched assignment|Request a schedule change|>Team<\/span><select/);
  });
});
