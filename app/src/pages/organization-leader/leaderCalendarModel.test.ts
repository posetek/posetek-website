import { describe, expect, it } from "vitest";
import { shiftDate } from "../insights/lib/expandedQuery";
import {
  calendarWeek, categoryOf, chipTitle, chipWords, doseText, firstWeekOfMonth, kindLabel, monthOfWeek, monthTitle, monthWeeks, orderSessions,
  playerShare, playersText, sessionDate, sessionMeta, sessionName, sessionTitle, shiftMonth, shownTeam, stepPeriod, weekTitle,
} from "./leaderCalendarModel";
import type { LeaderScheduleEvent, LeaderScheduleTeam, LeaderWorkout } from "./leaderSchedule";

const base = { timezone: "America/Los_Angeles", startTime: null, endTime: null, playerCount: null } as const;
const practice: LeaderScheduleEvent = { ...base, date: "2026-12-08", kind: "practice", source: "recurring", startTime: "17:30", endTime: "19:00",
  label: "Training", field: "Centennial Park Field 2", shared: true };
const game: LeaderScheduleEvent = { ...base, date: "2026-12-12", kind: "game", source: "dated", startTime: "10:00", endTime: "11:30", label: "vs Fairfield Fury" };
const workout = (title: string, minutes: number | null = 25, playerCount: number | null = 14): LeaderWorkout => ({ title, minutes, intent: null, playerCount, blocks: [] });
const thirdDay: LeaderScheduleEvent = { ...base, date: "2026-12-09", kind: "thirdDay", source: "assigned", playerCount: 14,
  trainingType: "assigned", workouts: [workout("Third day · Ball work, speed & jumps")] };
const planned: LeaderScheduleEvent = { ...base, date: "2026-12-11", kind: "thirdDay", source: "programPlan" };
const homework: LeaderScheduleEvent = { ...base, date: null, kind: "programTraining", source: "assigned", trainingType: "homework", playerCount: 9 };

describe("month matrix", () => {
  // 2027 opens on a Friday, so its months begin on every weekday.
  it.each([
    ["2027-02", "Monday", ["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"], "2027-02-01"],
    ["2026-12", "Tuesday", ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"], "2026-11-30"],
    ["2027-09", "Wednesday", ["2027-08-30", "2027-09-06", "2027-09-13", "2027-09-20", "2027-09-27"], "2027-08-30"],
    ["2027-04", "Thursday", ["2027-03-29", "2027-04-05", "2027-04-12", "2027-04-19", "2027-04-26"], "2027-03-29"],
    ["2027-01", "Friday", ["2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"], "2027-01-04"],
    ["2027-05", "Saturday", ["2027-04-26", "2027-05-03", "2027-05-10", "2027-05-17", "2027-05-24", "2027-05-31"], "2027-05-03"],
    ["2027-08", "Sunday", ["2027-07-26", "2027-08-02", "2027-08-09", "2027-08-16", "2027-08-23", "2027-08-30"], "2027-08-02"],
  ])("covers %s (starting on a %s) with whole Monday weeks and opens on its first Thursday's week", (month, _weekday, weeks, first) => {
    expect(monthWeeks(month)).toEqual(weeks);
    expect(firstWeekOfMonth(month)).toBe(first);
    expect(monthOfWeek(first)).toBe(month);
  });

  it("keeps every month of three years between four and six weeks, with the 1st and the last day inside", () => {
    for (let month = "2026-01"; month <= "2028-12"; month = shiftMonth(month, 1)) {
      const weeks = monthWeeks(month);
      expect(weeks.length).toBeGreaterThanOrEqual(4);
      expect(weeks.length).toBeLessThanOrEqual(6);
      expect(weeks[0] <= month + "-01" && shiftDate(weeks[0], 6) >= month + "-01").toBe(true);
      const last = shiftDate(shiftMonth(month, 1) + "-01", -1);
      expect(weeks.at(-1)! <= last && shiftDate(weeks.at(-1)!, 6) >= last).toBe(true);
      weeks.slice(1).forEach((week, index) => expect(week).toBe(shiftDate(weeks[index], 7)));
      // The week a month opens on is always one of its rows.
      expect(weeks).toContain(firstWeekOfMonth(month));
    }
  });

  it("shows each week in the month of its Thursday, across a year boundary", () => {
    expect(monthOfWeek("2026-11-30")).toBe("2026-12");
    expect(monthOfWeek("2026-12-28")).toBe("2026-12");
    expect(monthOfWeek("2027-01-04")).toBe("2027-01");
    expect(monthOfWeek("2027-03-29")).toBe("2027-04");
    expect(monthTitle("2026-12")).toBe("December 2026");
  });

  it("steps months to the first Thursday week and weeks by seven days, in both directions", () => {
    expect(stepPeriod("2026-12-07", "month", 1)).toBe("2027-01-04");
    expect(stepPeriod("2026-12-28", "month", 1)).toBe("2027-01-04");
    expect(stepPeriod("2027-01-04", "month", -1)).toBe("2026-11-30");
    expect(stepPeriod("2026-12-28", "month", -1)).toBe("2026-11-02");
    expect(stepPeriod("2027-02-22", "month", 1)).toBe("2027-03-01");
    expect(stepPeriod("2026-12-28", "week", 1)).toBe("2027-01-04");
    expect(stepPeriod("2026-12-07", "week", -1)).toBe("2026-11-30");
    expect(shiftMonth("2026-05", -17)).toBe("2024-12");
  });

  it("stops at both ends of the supported calendar instead of inventing weeks", () => {
    expect(stepPeriod("0001-01-01", "week", -1)).toBeNull();
    expect(stepPeriod("0001-01-01", "month", -1)).toBeNull();
    expect(stepPeriod("9999-12-20", "week", 1)).toBeNull();
    expect(stepPeriod("9999-12-20", "month", 1)).toBeNull();
    expect(monthWeeks("9999-12").at(-1)).toBe("9999-12-20");
    expect(monthWeeks("0001-01")[0]).toBe("0001-01-01");
    for (const wrong of ["2027-13", "2027-00", "nonsense", ""]) {
      expect(monthWeeks(wrong)).toEqual([]);
      expect(firstWeekOfMonth(wrong)).toBeNull();
    }
  });

  it("titles a phone week without a year, even across one", () => {
    expect(weekTitle("2026-12-07")).toBe("Dec 7 – 13");
    expect(weekTitle("2026-11-30")).toBe("Nov 30 – Dec 6");
    expect(weekTitle("2026-12-28")).toBe("Dec 28 – Jan 3");
  });
});

describe("sessions", () => {
  it("separates team sessions from PoseTek sessions", () => {
    expect([practice, game, thirdDay, homework, planned].map(categoryOf)).toEqual(["team", "team", "posetek", "posetek", "posetek"]);
  });

  it("lists team sessions first, then delivered PoseTek work, then planned work, each by time", () => {
    const day = "2026-12-08";
    const early: LeaderScheduleEvent = { ...thirdDay, date: day, startTime: "07:00", workouts: [workout("Ball mastery circuit")] };
    const late = { ...thirdDay, date: day };
    const plan = { ...planned, date: day };
    const morningGame = { ...game, date: day };
    expect(orderSessions([plan, late, practice, early, morningGame])).toEqual([morningGame, practice, early, late, plan]);
    const week = calendarWeek("2026-12-07", { id: "u12", name: "U12 Girls Premier", coaches: [], calendarStatus: "available",
      trainingStatus: "available", practiceNotes: ["Bring both balls.", "Bring both balls."], events: [plan, homework, practice, late] } as LeaderScheduleTeam);
    expect(week.days.map(item => item.date)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(week.days[1].sessions).toEqual([practice, late, plan]);
    expect(week.anyDay).toEqual([homework]);
    expect(week.notes).toEqual(["Bring both balls."]);
    expect(week.calendarStatus).toBe("available");
    expect(calendarWeek("2026-12-07", null).days.every(item => !item.sessions.length)).toBe(true);
    expect(calendarWeek("2026-12-07", null).calendarStatus).toBeNull();
  });

  it("titles sessions with the team's own label when it says more, else the workout, else the kind", () => {
    expect(sessionTitle(practice)).toBe("Practice");
    expect(sessionTitle({ ...practice, label: "Team practice" })).toBe("Practice");
    expect(sessionTitle({ ...practice, label: "Speed & agility" })).toBe("Speed & agility");
    expect(sessionTitle(game)).toBe("vs Fairfield Fury");
    expect(sessionTitle({ ...game, label: "Game" })).toBe("Game");
    expect(sessionTitle(thirdDay)).toBe("Third day · Ball work, speed & jumps");
    expect(sessionTitle({ ...thirdDay, workouts: undefined })).toBe("Third-day training");
    expect(sessionTitle(planned)).toBe("Third-day training");
    expect(sessionTitle(homework)).toBe("Homework");
    expect(sessionTitle({ ...homework, trainingType: "assigned" })).toBe("Program training");
    expect(kindLabel(game)).toBe("Game");
  });

  it("keeps a month chip to the first part of a long workout title", () => {
    expect(chipTitle(thirdDay)).toBe("Third day");
    expect(chipTitle({ ...thirdDay, workouts: [workout("Recovery · quads and ankles", 10)] })).toBe("Recovery");
    expect(chipTitle({ ...thirdDay, workouts: [workout("Ball mastery circuit", 10)] })).toBe("Ball mastery circuit");
    expect(chipTitle({ ...thirdDay, workouts: [workout("Speed · jumps", 10)] })).toBe("Speed · jumps");
  });

  it("gives tall chips a second line of time, or minutes and players", () => {
    expect(sessionMeta(practice)).toBe("5:30 PM – 7:00 PM");
    expect(sessionMeta({ ...practice, startTime: null, endTime: null })).toBe("Time not set");
    expect(sessionMeta(thirdDay)).toBe("25 min · 14 players");
    expect(sessionMeta({ ...thirdDay, playerCount: 1, workouts: [workout("Solo", null, 1)] })).toBe("1 player");
    expect(sessionMeta(planned)).toBe("Planned");
    expect(sessionMeta({ ...homework, playerCount: null })).toBe("Homework");
  });

  it("reads delivered players against the team's size, keeps any planned session quiet, and works without a size", () => {
    const circuit = (playerCount: number | null) => workout("Ball mastery circuit", 10, playerCount);
    const delivered: LeaderScheduleEvent = { ...thirdDay, kind: "programTraining", playerCount: 4, workouts: [circuit(4)] };
    const plan: LeaderScheduleEvent = { ...planned, kind: "programTraining", workouts: [circuit(null)] };
    const team: LeaderScheduleTeam = { id: "u12", name: "U12 Girls Premier", coaches: [], calendarStatus: "available", trainingStatus: "planned",
      events: [delivered, plan, practice, homework] };
    const sized = calendarWeek("2026-12-07", { ...team, rosterCount: 15 });
    const [shownDelivered] = sized.days[2].sessions;
    const [shownPlan] = sized.days[4].sessions;
    expect(sessionMeta(shownDelivered)).toBe("10 min · 4 of 15 players");
    expect(sessionMeta(sized.anyDay[0])).toBe("9 of 15 players");
    expect([sessionTitle(shownPlan), sessionMeta(shownPlan), kindLabel(shownPlan)]).toEqual(["Ball mastery circuit", "Planned · 10 min", "Program training"]);
    expect([shownPlan.rosterCount, sized.days[1].sessions[0].rosterCount]).toEqual([undefined, undefined]);
    expect(playersText({ ...delivered, playerCount: 1, rosterCount: 1 })).toBe("1 of 1 player");
    expect(playerShare({ ...delivered, rosterCount: 15 })).toBe("4 of 15");
    // A size below the count (the roster changed) or no size (an earlier server) shows the count alone.
    expect(playersText({ ...delivered, rosterCount: 3 })).toBe("4 players");
    const unsized = calendarWeek("2026-12-07", { ...team, events: [...team.events, { ...delivered, date: "2026-12-10", rosterCount: 99 }] });
    expect(unsized.days[2].sessions[0]).toBe(delivered);
    expect(sessionMeta(unsized.days[2].sessions[0])).toBe("10 min · 4 players");
    expect(unsized.days[3].sessions[0].rosterCount).toBeUndefined();
  });

  it("names a month chip by what it shows, then team or PoseTek and the date", () => {
    expect(sessionName(practice, "2026-12-07", false)).toBe("5:30 PM Practice, Team, Tuesday, December 8");
    expect(sessionName({ ...game, endTime: null }, "2026-12-07", false)).toBe("Game 10:00 AM vs Fairfield Fury, Team, Saturday, December 12");
    expect(sessionName({ ...game, label: "Game" }, "2026-12-07", false)).toBe("Game 10:00 AM, Team, Saturday, December 12");
    expect(sessionName({ ...practice, startTime: null, endTime: null }, "2026-12-07", false)).toBe("Practice, Team, Tuesday, December 8");
    expect(sessionName(thirdDay, "2026-12-07", false)).toBe("Third day · Ball work, speed & jumps, PoseTek, Wednesday, December 9");
    expect(sessionName({ ...thirdDay, timing: "windowOpen", date: "2026-12-07" }, "2026-12-07", false))
      .toBe("Third day · Ball work, speed & jumps, PoseTek, from Monday, December 7");
    expect(sessionName(planned, "2026-12-07", false)).toBe("Third-day training, PoseTek, planned, Friday, December 11");
    expect(sessionName(homework, "2026-12-07", false)).toBe("Homework, PoseTek, any day, week of December 7");
    expect(sessionDate(homework, "2026-12-28")).toBe("Any day, week of December 28");
    expect(sessionDate({ ...thirdDay, timing: "windowOpen" }, "2026-12-07")).toBe("From Wednesday, December 9");
  });

  it("names a week row by both of its lines, then team or PoseTek and the date", () => {
    expect(sessionName(practice, "2026-12-07", true)).toBe("Practice, 5:30 PM – 7:00 PM, Team, Tuesday, December 8");
    expect(sessionName(game, "2026-12-07", true)).toBe("Game vs Fairfield Fury, 10:00 AM – 11:30 AM, Team, Saturday, December 12");
    expect(sessionName({ ...practice, startTime: null, endTime: null }, "2026-12-07", true)).toBe("Practice, Time not set, Team, Tuesday, December 8");
    expect(sessionName(thirdDay, "2026-12-07", true)).toBe("Third day · Ball work, speed & jumps, 25 min · 14 players, PoseTek, Wednesday, December 9");
    expect(sessionName(planned, "2026-12-07", true)).toBe("Third-day training, Planned, PoseTek, Friday, December 11");
    expect(sessionName(homework, "2026-12-07", true)).toBe("Homework, 9 players, PoseTek, any day, week of December 7");
  });

  it("starts every name with the chip's visible words", () => {
    const long = { ...practice, label: "Finishing and crossing · weak foot" };
    for (const event of [practice, game, { ...game, label: "Game" }, thirdDay, planned, homework, long]) {
      expect(sessionName(event, "2026-12-07", false).startsWith(chipWords(event, false).join(" "))).toBe(true);
      expect(sessionName(event, "2026-12-07", true).startsWith(chipWords(event, true).join(" ") + ", " + sessionMeta(event))).toBe(true);
    }
    expect(chipWords(long, false)).toEqual(["5:30 PM", "Finishing and crossing"]);
  });
});

describe("team shown", () => {
  const teams = [{ id: "u9-girls" }, { id: "u12-girls" }];
  it("keeps the address's team while the list is unknown, and when the list has it", () => {
    expect(shownTeam("u12-girls", null)).toBe("u12-girls");
    expect(shownTeam("other-club-team", null)).toBe("other-club-team");
    expect(shownTeam(null, null)).toBeNull();
    expect(shownTeam("u12-girls", teams)).toBe("u12-girls");
  });

  it("falls back to the first team for a missing or foreign team, and to none without teams", () => {
    expect(shownTeam(null, teams)).toBe("u9-girls");
    expect(shownTeam("other-club-team", teams)).toBe("u9-girls");
    expect(shownTeam("other-club-team", [])).toBeNull();
    expect(shownTeam(null, [])).toBeNull();
  });
});

describe("doses", () => {
  const block = { name: "Drill", sets: null, reps: null, repUnit: null, perSide: false };
  it.each([
    [{ sets: 3, reps: 10, repUnit: "reps", perSide: true }, "3 × 10 reps each side"],
    [{ sets: 3, reps: 5, repUnit: "minutes" }, "3 × 5 min"],
    [{ sets: 1, reps: 480, repUnit: "seconds" }, "8 min"],
    [{ reps: 480, repUnit: "seconds" }, "8 min"],
    [{ sets: 2, reps: 60, repUnit: "seconds" }, "2 × 1 min"],
    [{ reps: 90, repUnit: "seconds" }, "90 seconds"],
    [{ sets: 4, reps: 1, repUnit: "seconds" }, "4 × 1 second"],
    [{ reps: 1, repUnit: "reps" }, "1 rep"],
    [{ reps: 12 }, "12 reps"],
    [{ reps: 12, repUnit: " " }, "12 reps"],
    [{ sets: 2, reps: 20, repUnit: "m" }, "2 × 20 m"],
    [{ reps: 30, repUnit: "meters", perSide: true }, "30 m each side"],
    [{ sets: 2, reps: 15, repUnit: "yards" }, "2 × 15 yards"],
    [{ sets: 3 }, "3 sets"],
    [{ sets: 1 }, "1 set"],
    [{ perSide: true }, ""],
    [{ sets: 0, reps: 0 }, ""],
  ])("writes %o as %j", (dose, text) => expect(doseText({ ...block, ...dose })).toBe(text));
});
