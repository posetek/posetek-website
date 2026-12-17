import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import LeaderTeamCalendar, { CalendarView, SessionDetails, type CalendarState, type WeekView } from "./LeaderTeamCalendar";
import { shiftDate } from "../insights/lib/expandedQuery";
import { calendarWeek, monthWeeks } from "./leaderCalendarModel";
import type { LeaderSchedule, LeaderScheduleEvent, LeaderScheduleTeam, LeaderWorkout } from "./leaderSchedule";
import { cacheFor, readKey } from "./scheduleCache";

vi.mock("../../lib/firebase", () => ({ cloud: { httpsCallable: () => vi.fn() } }));

const zone = { timezone: "America/Los_Angeles", startTime: null, endTime: null, playerCount: null } as const;
const field = { field: "Centennial Park Field 2", shared: true };
const practice = (date: string): LeaderScheduleEvent => ({ ...zone, ...field, date, kind: "practice", source: "recurring", label: "Training",
  startTime: "17:30", endTime: "19:00" });
const ballMastery: LeaderWorkout = { title: "Ball mastery circuit", minutes: 10, intent: null, playerCount: 14,
  blocks: [{ name: "Ball mastery circuit", sets: 1, reps: 480, repUnit: "seconds", perSide: false }] };
const thirdDayWorkout: LeaderWorkout = { title: "Third day · Ball work, speed & jumps", minutes: 25, intent: "Quick feet first, then speed.", playerCount: 9,
  blocks: [
    { name: "Toe taps", sets: 3, reps: 30, repUnit: "seconds", perSide: false },
    { name: "Single-leg hops", sets: 3, reps: 6, repUnit: "reps", perSide: true },
    { name: "Flying 20s", sets: 4, reps: 20, repUnit: "m", perSide: false },
  ] };
const recovery: LeaderWorkout = { title: "Recovery · quads and ankles", minutes: 10, intent: null, playerCount: 3,
  blocks: [{ name: "Quad stretch", sets: 2, reps: 30, repUnit: "seconds", perSide: true }] };
const delivered = (date: string | null, workouts?: LeaderWorkout[], extra: Partial<LeaderScheduleEvent> = {}): LeaderScheduleEvent => ({
  ...zone, date, kind: "thirdDay", source: "assigned", trainingType: "assigned", playerCount: 14, ...(workouts && { workouts }), ...extra });
const planned: LeaderScheduleEvent = { ...zone, date: "2026-12-10", kind: "thirdDay", source: "programPlan" };
const game: LeaderScheduleEvent = { ...zone, date: "2026-12-12", kind: "game", source: "dated", label: "vs Fairfield Fury", startTime: "10:00", endTime: "11:30" };
const homework = delivered(null, [{ ...ballMastery, title: "Juggling ladder" }], { kind: "programTraining", trainingType: "homework" });

const team = (events: LeaderScheduleEvent[], practiceNotes?: string[]): LeaderScheduleTeam => ({ id: "u12-girls", name: "U12 Girls Premier",
  coaches: ["Coach Rivera"], calendarStatus: "available", trainingStatus: "available", events, ...(practiceNotes && { practiceNotes }) });
const programWeek = team([
  delivered("2026-12-07", [ballMastery], { timing: "windowOpen" }),
  practice("2026-12-08"), delivered("2026-12-08", [{ ...recovery, playerCount: 14 }]),
  practice("2026-12-10"), delivered("2026-12-10", [thirdDayWorkout, { ...recovery, title: "Third day · Recovery", playerCount: 3 }], { playerCount: 12 }),
  delivered("2026-12-10", [ballMastery], { kind: "programTraining" }), delivered("2026-12-10", [recovery], { kind: "programTraining", playerCount: 3 }), planned,
  game, homework,
], ["Centennial Park Field 2 is shared with U13 Boys Elite on Thursdays."]);
const today = "2026-12-08";
const weeks = (status: (week: string) => WeekView["status"] = () => "ready"): WeekView[] => monthWeeks("2026-12").map(week => ({
  status: status(week), week: calendarWeek(week, status(week) !== "ready" ? null : week === "2026-12-07" ? programWeek : team([practice(shiftDate(week, 1))])),
}));
const state = (patch: Partial<CalendarState> = {}): CalendarState => ({ layout: "month", weekStart: "2026-12-07", today,
  teams: [{ id: "u9-girls", name: "U9 Girls Premier" }, { id: "u12-girls", name: "U12 Girls Premier" }, { id: "u13-boys", name: "U13 Boys Elite" }],
  teamId: "u12-girls", teamName: "U12 Girls Premier", weeks: weeks(), status: "ready", ...patch });
const view = (patch: Partial<CalendarState> = {}) => renderToStaticMarkup(<CalendarView state={state(patch)} onTeam={() => {}} onWeekChange={() => {}} onRetry={() => {}}/>);
const cell = (html: string, date: string) => html.slice(html.indexOf(`dateTime="${date}"`), html.indexOf("</td>", html.indexOf(`dateTime="${date}"`)));

describe("team calendar, month", () => {
  const html = view();

  it("shows one team's month with a two-item legend and month navigation", () => {
    expect(html).toContain('<h2 aria-live="polite">December 2026</h2>');
    expect(html).toContain('<caption class="leader-sr">December 2026 · U12 Girls Premier</caption>');
    expect(html).toMatch(/<ul class="leader-calendar-legend" aria-label="Legend"><li data-category="team">Team<\/li><li data-category="posetek">PoseTek<\/li><\/ul>/);
    expect(html).toContain('<option value="u12-girls" selected="">U12 Girls Premier</option>');
    expect(html).not.toContain("All teams");
    for (const label of ["Previous month", "Next month"]) expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain(">Today</button>");
    expect(html.match(/<th scope="col">/g)).toHaveLength(7);
    expect(html).toContain('<abbr title="Monday">Mon</abbr>');
  });

  it("covers whole Monday weeks, dims days outside the month and marks today", () => {
    expect(html.match(/<tbody /g)).toHaveLength(5);
    expect(html).toMatch(/<td data-outside="true"><time class="leader-calendar-date" dateTime="2026-11-30">/);
    expect(html).toContain('<span aria-hidden="true">Dec 1</span>');
    expect(html).toContain('<span aria-hidden="true">Jan 1</span>');
    expect(html).toMatch(/<td data-today="true"><time class="leader-calendar-date" dateTime="2026-12-08"><span aria-hidden="true">8<\/span><span class="leader-sr">Today, Tuesday, December 8<\/span>/);
    expect(html.match(/data-today/g)).toHaveLength(1);
  });

  it("colours team and PoseTek sessions and names each chip by what it shows, then team or PoseTek and the date", () => {
    expect(html).toMatch(/data-category="team" data-kind="practice" aria-label="5:30 PM Practice, Team, Tuesday, December 8">5:30 PM Practice</);
    expect(html).toMatch(/data-category="team" data-kind="game" aria-label="Game 10:00 AM vs Fairfield Fury, Team, Saturday, December 12"><b>Game<\/b> 10:00 AM vs Fairfield Fury</);
    expect(html).toMatch(/data-category="posetek" data-kind="thirdDay" aria-label="Ball mastery circuit, PoseTek, from Monday, December 7">Ball mastery circuit</);
    expect(html).toMatch(/aria-label="Recovery · quads and ankles, PoseTek, Tuesday, December 8">Recovery</);
    expect(html).toMatch(/aria-label="Third day · Ball work, speed &amp; jumps, PoseTek, Thursday, December 10">Third day</);
  });

  it("puts team sessions first and folds a busy day into +N more", () => {
    const thursday = cell(html, "2026-12-10");
    expect(thursday.match(/<button type="button" class="leader-calendar-chip"/g)).toHaveLength(3);
    expect(thursday.indexOf("5:30 PM Practice")).toBeLessThan(thursday.indexOf(">Third day<"));
    expect(thursday).toContain('aria-label="+2 more on Thursday, December 10">+2 more</button>');
    expect(thursday).not.toContain("data-planned");
    expect(html.match(/leader-calendar-more/g)).toHaveLength(1);
  });

  it("gives sessions without a day one slim row under their week", () => {
    expect(html.match(/<tr class="leader-calendar-strip">/g)).toHaveLength(1);
    expect(html).toMatch(/<tr class="leader-calendar-strip"><td colSpan="7"><div><span class="leader-calendar-strip-label">Any day<\/span><ul><li><button[^>]*aria-label="Juggling ladder, PoseTek, any day, week of December 7">Juggling ladder</);
    expect(html.indexOf("Juggling ladder")).toBeGreaterThan(html.indexOf('dateTime="2026-12-13"'));
    expect(html.indexOf("Juggling ladder")).toBeLessThan(html.indexOf('dateTime="2026-12-14"'));
  });

  it("keeps weeks still loading as quiet skeletons and a failed week as its own retry", () => {
    const partial = view({ weeks: weeks(week => week === "2026-12-14" ? "loading" : week === "2026-12-21" ? "error" : "ready") });
    expect(partial).toContain('<tbody data-status="loading">');
    expect(partial).toContain('<span class="leader-calendar-skeleton" aria-hidden="true"></span>');
    expect(partial).toMatch(/<tbody data-status="error">.*<tr class="leader-calendar-strip"><td colSpan="7"><span class="leader-calendar-failed">Couldn’t load · <button type="button">Retry<\/button>/);
    expect(partial).toContain("5:30 PM Practice");
    expect(partial).not.toContain("Nothing scheduled");
  });

  it("says nothing is scheduled only once every week has loaded empty", () => {
    const empty = monthWeeks("2026-12").map(week => ({ status: "ready" as const, week: calendarWeek(week, team([])) }));
    expect(view({ weeks: empty })).toContain('<p class="leader-calendar-message" role="status">Nothing scheduled this month.</p>');
    expect(view({ weeks: empty })).toContain("<table");
    expect(view({ weeks: empty.map((week, index) => index ? week : { ...week, status: "loading" }) })).not.toContain("Nothing scheduled");
  });

  it("says there is no team calendar, rather than nothing scheduled, when the data says the calendar is not set", () => {
    const month = (status: (index: number) => LeaderScheduleTeam["calendarStatus"], events: LeaderScheduleEvent[] = []) =>
      monthWeeks("2026-12").map((week, index) => ({ status: "ready" as const, week: calendarWeek(week, { ...team(events), calendarStatus: status(index) }) }));
    const unset = view({ weeks: month(index => index === 2 ? "notSet" : "available") });
    expect(unset).toContain('<p class="leader-calendar-message" role="status">No team calendar this month.</p>');
    expect(unset).not.toContain("Nothing scheduled");
    // "partial" cannot tell, so it keeps the usual line; sessions on screen need no line at all.
    expect(view({ weeks: month(() => "partial") })).toContain("Nothing scheduled this month.");
    expect(view({ weeks: month(() => "notSet", [delivered("2026-12-09", [ballMastery])]) })).not.toContain("leader-calendar-message");
    const week = (status: LeaderScheduleTeam["calendarStatus"]) => view({ layout: "week", weeks: [{ status: "ready", week: calendarWeek("2026-12-07", { ...team([]), calendarStatus: status }) }] });
    expect(week("notSet")).toContain("No team calendar this week.");
    expect(week("available")).toContain("Nothing scheduled this week.");
  });

  it("keeps the existing access wording, and says when there are no teams", () => {
    const denied = view({ status: "denied" });
    expect(denied).toContain('role="alert"><p>Access to this schedule is unavailable.</p><button type="button" class="leader-button">Try again</button>');
    expect(denied).not.toContain("<table");
    const none = view({ status: "noTeams", teams: [], teamId: null, teamName: null });
    expect(none).toContain('<p class="leader-calendar-message">No teams yet.</p>');
    expect(none).not.toContain("leader-calendar-toolbar");
    expect(view({ status: "teamsFailed", teams: [], teamId: null, teamName: null })).toContain("Couldn’t load · <button");
  });
});

describe("team calendar, phone week", () => {
  const html = view({ layout: "week", weeks: weeks().filter(({ week }) => week.weekStart === "2026-12-07") });

  it("lists the seven days with the week's range and week navigation", () => {
    expect(html).toContain('data-layout="week"');
    expect(html).toContain('<h2 aria-live="polite">Dec 7 – 13</h2>');
    for (const label of ["Previous week", "Next week"]) expect(html).toContain(`aria-label="${label}"`);
    expect(html).not.toContain("<table");
    expect(html.match(/<time class="leader-calendar-weekday"/g)).toHaveLength(7);
    expect(html).toMatch(/<li data-today="true"><time class="leader-calendar-weekday" dateTime="2026-12-08"><span aria-hidden="true">Tue<\/span><strong aria-hidden="true">8<\/strong><span class="leader-sr">Today, Tuesday, December 8<\/span>/);
  });

  it("stacks every session as a two-line chip, team first, with a dash for empty days and any-day work last", () => {
    expect(html).not.toContain("more</button>");
    const thursday = html.slice(html.indexOf('dateTime="2026-12-10"'), html.indexOf('dateTime="2026-12-11"'));
    expect(thursday.match(/data-size="tall"/g)).toHaveLength(5);
    expect(thursday).toMatch(/aria-label="Practice, 5:30 PM – 7:00 PM, Team, Thursday, December 10"><span class="leader-calendar-chip-title">Practice<\/span><span class="leader-calendar-chip-meta">5:30 PM – 7:00 PM<\/span>/);
    expect(thursday).toContain('aria-label="Third-day training, Planned, PoseTek, Thursday, December 10"><span class="leader-calendar-chip-title">Third-day training</span>');
    expect(thursday).toContain('<span class="leader-calendar-chip-title">Third day · Ball work, speed &amp; jumps</span><span class="leader-calendar-chip-meta">25 min · 12 players</span>');
    expect(thursday).toMatch(/data-planned="true" data-size="tall"[^>]*><span class="leader-calendar-chip-title">Third-day training<\/span><span class="leader-calendar-chip-meta">Planned<\/span>/);
    expect(thursday.lastIndexOf("data-planned")).toBeGreaterThan(thursday.lastIndexOf("data-category=\"team\""));
    expect(html).toContain('<span class="leader-calendar-chip-title"><b>Game</b> vs Fairfield Fury</span><span class="leader-calendar-chip-meta">10:00 AM – 11:30 AM</span>');
    expect(html.match(/<span class="leader-calendar-none">/g)).toHaveLength(3);
    expect(html).toMatch(/<h3 id="[^"]+">Any day this week<\/h3><ul class="leader-calendar-stack"><li><button[^>]*><span class="leader-calendar-chip-title">Juggling ladder<\/span><span class="leader-calendar-chip-meta">10 min · 14 players<\/span>/);
    expect(html.indexOf("Any day this week")).toBeGreaterThan(html.indexOf('dateTime="2026-12-13"'));
  });

  it("shows a failed week's retry above its days and no dashes", () => {
    const failed = view({ layout: "week", weeks: [{ status: "error", week: calendarWeek("2026-12-07", null) }] });
    expect(failed).toContain("Couldn’t load · <button");
    expect(failed).not.toContain("leader-calendar-none");
    expect(view({ layout: "week", weeks: [{ status: "ready", week: calendarWeek("2026-12-07", team([])) }] })).toContain("Nothing scheduled this week.");
  });
});

describe("session details", () => {
  const week = calendarWeek("2026-12-07", programWeek);
  const details = (event: LeaderScheduleEvent) => renderToStaticMarkup(<SessionDetails event={event} week={week} titleId="title"/>);

  it("shows a PoseTek session's workouts, one per group of players, with numbered doses", () => {
    const html = details(programWeek.events[4]);
    expect(html).toContain('<p class="leader-calendar-tag" data-category="posetek"><span>PoseTek</span>Third-day training</p>');
    expect(html).toContain('<h2 id="title">Third day · Ball work, speed &amp; jumps</h2>');
    expect(html).toContain("<dt>Date</dt><dd>Thursday, December 10</dd>");
    expect(html).toContain("<dt>Players</dt><dd>12 assigned</dd>");
    expect(html).not.toContain("<dt>Time</dt>");
    expect(html).toContain("<h3>9 players</h3>");
    expect(html).toContain("<h3>3 players</h3>");
    expect(html).toContain('<p class="leader-calendar-workout-title">Third day · Ball work, speed &amp; jumps</p><p class="leader-calendar-workout-meta">25 min</p><p>Quick feet first, then speed.</p>');
    expect(html).toContain("<ol><li><strong>Toe taps</strong><span>3 × 30 seconds</span></li><li><strong>Single-leg hops</strong><span>3 × 6 reps each side</span></li><li><strong>Flying 20s</strong><span>4 × 20 m</span></li></ol>");
    expect(html).not.toContain("Practice notes");
  });

  it("heads a single workout with its own title and opening day", () => {
    const html = details(programWeek.events[0]);
    expect(html).toContain('<h2 id="title">Ball mastery circuit</h2>');
    expect(html).toContain("<dd>From Monday, December 7</dd>");
    expect(html).not.toContain("<h3>");
    expect(html).toContain("<li><strong>Ball mastery circuit</strong><span>8 min</span></li>");
  });

  it("shows a practice's time, shared field and that week's notes", () => {
    const html = details(programWeek.events[1]);
    expect(html).toContain('<p class="leader-calendar-tag" data-category="team"><span>Team</span>Practice</p>');
    expect(html).toContain("<dt>Time</dt><dd>5:30 PM – 7:00 PM</dd>");
    expect(html).toContain("<dt>Field</dt><dd>Centennial Park Field 2 · Shared field</dd>");
    expect(html).toContain("<h3>Practice notes</h3><ul><li>Centennial Park Field 2 is shared with U13 Boys Elite on Thursdays.</li></ul>");
    expect(html).not.toContain("<dt>Players</dt>");
    expect(details({ ...programWeek.events[1], source: "reviewedPlan", startTime: null, endTime: null, shared: false }))
      .toMatch(/<dt>Time<\/dt><dd>Not set<\/dd>.*<dd>Centennial Park Field 2<\/dd>.*From the club practice plan\./);
    expect(details(game)).not.toContain("Practice notes");
    expect(details(game)).toContain("<span>Team</span>Game</p><h2 id=\"title\">vs Fairfield Fury</h2>");
  });

  it("shows individual or edited workouts as one plain entry, alone or after the shared ones", () => {
    const individual: LeaderWorkout = { title: "Individual session", minutes: 12, intent: null, playerCount: 3, blocks: [] };
    const alone = details(delivered("2026-12-09", [individual], { playerCount: 3 }));
    expect(alone).toContain('<h2 id="title">Individual session</h2>');
    expect(alone).toContain("<dt>Players</dt><dd>3 assigned</dd>");
    expect(alone).toContain('<section class="leader-calendar-workout"><p class="leader-calendar-workout-meta">12 min</p></section>');
    for (const missing of ["<h3>", "<ol>", "leader-calendar-note"]) expect(alone).not.toContain(missing);
    const untimed = details(delivered("2026-12-09", [{ ...individual, minutes: null }], { playerCount: 3 }));
    expect(untimed).toContain('<h2 id="title">Individual session</h2>');
    expect(untimed).toContain("<dt>Players</dt><dd>3 assigned</dd>");
    for (const missing of ["<section", " min<", "leader-calendar-note"]) expect(untimed).not.toContain(missing);
    const mixed = details(delivered("2026-12-10", [thirdDayWorkout, individual], { playerCount: 12 }));
    expect(mixed).toContain('<h2 id="title">Third day · Ball work, speed &amp; jumps</h2>');
    expect(mixed).toMatch(/<section class="leader-calendar-workout"><h3>3 players<\/h3><p class="leader-calendar-workout-title">Individual session<\/p><p class="leader-calendar-workout-meta">12 min<\/p><\/section><\/div>$/);
    expect(mixed).not.toContain("leader-calendar-note");
  });

  it("says in one line what is missing", () => {
    const plan = details(planned);
    expect(plan).toContain("Planned. Not sent to players yet.");
    expect(plan).toContain("Workout details aren’t available yet.");
    expect(plan).not.toContain("<dt>Players</dt>");
    expect(details(delivered("2026-12-09"))).toContain("Workout details aren’t available yet.");
    expect(details(delivered("2026-12-09"))).not.toContain("Planned.");
    expect(details(homework)).toContain("<dd>Any day, week of December 7</dd>");
    expect(details(homework)).toContain("<span>PoseTek</span>Homework</p>");
  });
});

describe("team calendar container", () => {
  const props = { organizationId: "vacaville-united", onTeam: () => {}, weekStart: "2026-12-07", onWeekChange: () => {}, today };
  const pending = () => vi.fn(() => new Promise<never>(() => {}));
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const refusal = () => Promise.reject(Object.assign(Error("refused"), { code: "functions/permission-denied" }));
  // Static rendering runs no effects, so each case fills the calendar's cache the way its reads would have.
  async function answer(loadWeek: object, teamId: string | null, weeksRead: string[], result: () => Promise<LeaderSchedule>) {
    for (const week of weeksRead) cacheFor<LeaderSchedule>(loadWeek).need(readKey(props.organizationId, teamId, week), result);
    await settle();
  }
  const teamList = async () => ({ organizationId: props.organizationId, teamId: null, weekStart: "2026-12-07",
    teams: [{ ...team([]), id: "u9-girls", name: "U9 Girls Premier" }, team([])] });

  it("opens on the first team, loading its month in place, and hands the header the team shown", () => {
    const loadWeek = vi.fn(() => new Promise<never>(() => {}));
    const header = vi.fn((teamId: string | null) => <p id="header">{teamId}</p>);
    const html = renderToStaticMarkup(<LeaderTeamCalendar {...props} teamId={null} teams={state().teams} loadWeek={loadWeek} renderHeader={header}/>);
    expect(header).toHaveBeenCalledWith("u9-girls");
    expect(html.indexOf('id="header"')).toBeLessThan(html.indexOf("leader-calendar-toolbar"));
    expect(html).toContain('<option value="u9-girls" selected="">U9 Girls Premier</option>');
    expect(html).toContain("December 2026");
    expect(html.match(/<tbody data-status="loading">/g)).toHaveLength(5);
    expect(html).not.toContain("Nothing scheduled");
  });

  it("keeps a team named in the address and waits quietly for the team list", () => {
    const loadWeek = vi.fn(() => new Promise<never>(() => {}));
    const named = renderToStaticMarkup(<LeaderTeamCalendar {...props} teamId="u14-boys" teams={[]} loadWeek={loadWeek} layout="week"/>);
    expect(named).toContain('<option value="u14-boys" selected="">Selected team</option>');
    expect(named).toContain("Dec 7 – 13");
    const waiting = renderToStaticMarkup(<LeaderTeamCalendar {...props} teamId={null} teams={[]} loadWeek={loadWeek}/>);
    expect(waiting).toContain('<select disabled=""><option value="" selected="">Loading…</option></select>');
    expect(waiting).not.toContain("No teams yet.");
  });

  it("shows the month of the address week's Thursday", () => {
    const loadWeek = vi.fn(() => new Promise<never>(() => {}));
    const html = renderToStaticMarkup(<LeaderTeamCalendar {...props} weekStart="2026-12-28" teamId="u12-girls" teams={state().teams} loadWeek={loadWeek}/>);
    expect(html).toContain("December 2026");
    const january = renderToStaticMarkup(<LeaderTeamCalendar {...props} weekStart="2027-01-04" teamId="u12-girls" teams={state().teams} loadWeek={loadWeek}/>);
    expect(january).toContain("January 2027");
    expect(january).toContain('dateTime="2026-12-28"');
  });

  it("shows weeks another calendar already read", async () => {
    const loadWeek = pending();
    await answer(loadWeek, "u12-girls", ["2026-12-07"], async () => ({ organizationId: props.organizationId, teamId: "u12-girls",
      weekStart: "2026-12-07", teams: [programWeek] }));
    const html = renderToStaticMarkup(<LeaderTeamCalendar {...props} teamId="u12-girls" teams={state().teams} loadWeek={loadWeek} layout="week"/>);
    expect(html).toContain('<div class="leader-calendar-week" data-status="ready">');
    expect(html).toContain("Juggling ladder");
  });

  it("shows the first team instead of a team that is not on the organization's list", () => {
    const html = renderToStaticMarkup(<LeaderTeamCalendar {...props} teamId="other-club-team" teams={state().teams} loadWeek={pending()}/>);
    expect(html).toContain('<option value="u9-girls" selected="">U9 Girls Premier</option>');
    expect(html).not.toContain("other-club-team");
    expect(html).toContain("leader-calendar-toolbar");
  });

  it("waits for the team list when a team named in the address is refused, then falls back with the picker in place", async () => {
    const loadWeek = pending();
    await answer(loadWeek, "other-club-team", monthWeeks("2026-12"), refusal);
    const waiting = renderToStaticMarkup(<LeaderTeamCalendar {...props} teamId="other-club-team" teams={[]} loadWeek={loadWeek}/>);
    expect(waiting).not.toContain("Access to this schedule is unavailable.");
    expect(waiting).toContain('<option value="other-club-team" selected="">Selected team</option>');
    expect(waiting.match(/<tbody data-status="loading">/g)).toHaveLength(5);
    await answer(loadWeek, null, ["2026-12-07"], teamList);
    const fallen = renderToStaticMarkup(<LeaderTeamCalendar {...props} teamId="other-club-team" teams={[]} loadWeek={loadWeek}/>);
    expect(fallen).toContain('<select><option value="u9-girls" selected="">U9 Girls Premier</option><option value="u12-girls">U12 Girls Premier</option></select>');
    expect(fallen).not.toContain("Access to this schedule is unavailable.");
  });

  it("asks to retry the team list when it fails and the named team is refused", async () => {
    const loadWeek = pending();
    await answer(loadWeek, "other-club-team", monthWeeks("2026-12"), refusal);
    await answer(loadWeek, null, ["2026-12-07"], () => Promise.reject(Error("offline")));
    const html = renderToStaticMarkup(<LeaderTeamCalendar {...props} teamId="other-club-team" teams={[]} loadWeek={loadWeek}/>);
    expect(html).toContain("Couldn’t load · <button");
    expect(html).not.toContain("<table");
  });

  it("keeps the access message when the organization itself is refused", async () => {
    const listRefused = pending();
    await answer(listRefused, null, ["2026-12-07"], refusal);
    expect(renderToStaticMarkup(<LeaderTeamCalendar {...props} teamId={null} teams={[]} loadWeek={listRefused}/>))
      .toContain("Access to this schedule is unavailable.");
    const teamRefused = pending();
    await answer(teamRefused, "u12-girls", ["2026-12-14"], refusal);
    const html = renderToStaticMarkup(<LeaderTeamCalendar {...props} teamId="u12-girls" teams={state().teams} loadWeek={teamRefused}/>);
    expect(html).toContain("Access to this schedule is unavailable.");
    expect(html).not.toContain("leader-calendar-toolbar");
  });
});
