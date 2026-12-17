import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { clubCall } from "../../lib/organization-data";
import { getAdminLeaderPreviewAccess, getOrganizationLeaderAccess } from "../../lib/organization-leader-access";
import { checkReport, getLeaderReport, getRecoveryPlayers, reportDates, reportWeek, validReportDates } from "./leaderReport";
import type { WeeklyOutreach } from "./weeklyReminderReport";
import type { LeaderQuery, LeaderReport, Metrics, TeamMetrics, TeamPlayerRow } from "./leaderReport";
import { CoachActivity, CoachRanking, TeamActivity, TeamPlayers } from "./LeaderActivity";

const { invoke, callable } = vi.hoisted(() => {
  const invoke = vi.fn();
  return { invoke, callable: vi.fn(() => invoke) };
});
vi.mock("../../lib/firebase", () => ({ cloud: { httpsCallable: callable } }));
vi.mock("../../lib/organization-data", () => ({ clubCall: vi.fn() }));
const mockedCall = vi.mocked(clubCall);
const query: LeaderQuery = { organizationId: "club-a", teamId: null, startDate: "2026-11-25", endDate: "2026-12-01" };
const totals: Metrics = { roster: 12, activePlayers: 8, returningPlayers: 2, collectedPlayers: 10, activeMinutes: 87,
  workoutsStarted: 8, workoutsCompleted: 7, recordedMinutes: 87, estimatedMinutes: 13 };
const coach: WeeklyOutreach = { reminderCount: 2, textsSent: 10, textsDelivered: 8, weeklyStatus: "partial", missingContactPlayers: 2, optedOutPlayers: 1, coachUid: "coach-a", coachName: "Coach A", teamId: "team-a", teamName: "Team A", rosterPlayers: 12,
  sentPlayers: 9, deliveredPlayers: 7, unavailablePlayers: 3, lastSentAtMs: Date.parse("2026-11-30T00:15:00Z"), coverage: "complete" };
const report: LeaderReport = { ...query, organizationName: "Club A", teams: [{ id: "team-a", name: "Team A" }],
  totals, teamRows: [{ ...totals, teamName: "Team A", teamId: "team-a" }], coachActivity: { outreach: [coach], ranking: [] } };
const athlete: TeamPlayerRow = { teamId: "team-a", displayName: "Alex Green",
  signIn: { status: "recorded", lastSignInAtMillis: Date.parse("2026-12-03T00:30:00Z") },
  activeMinutes: 12.5, lastActiveDate: "2026-11-26", workoutsStarted: 3, workoutsCompleted: 2 };

beforeEach(() => vi.clearAllMocks());

describe("organization leader report contract", () => {
  it("uses the previous seven and previous 365 local calendar dates including today", () => {
    expect(reportDates(7, "2026-12-01")).toEqual({ startDate: "2026-11-25", endDate: "2026-12-01" });
    expect(reportDates(365, "2026-12-01").startDate).toBe("2025-12-02");
    expect(validReportDates({ startDate: "2025-12-01", endDate: "2026-01-01" }, "2026-12-01")).toBe(false);
    expect(validReportDates({ startDate: "2026-11-01", endDate: "2026-11-01" }, "2026-12-01")).toBe(true);
    for (const bad of ["2026-02-30", "tomorrow", "2026-12-02"]) expect(validReportDates({ startDate: bad, endDate: bad }, "2026-12-01")).toBe(false);
  });
  it("navigates Monday–Sunday in Pacific calendar dates and stops the current week at today", () => {
    const today = "2027-01-01";
    const current = reportWeek(today, today);
    expect(current).toEqual({ startDate: "2026-12-28", endDate: today });
    const previous = reportWeek(current.endDate, today, -1);
    expect(previous).toEqual({ startDate: "2026-12-21", endDate: "2026-12-27" });
    expect(reportWeek(previous.endDate, today, 1)).toEqual(current);
    expect(reportWeek("2024-03-10", today)).toEqual({ startDate: "2024-03-04", endDate: "2024-03-10" });
    expect(reportWeek("2024-11-03", today)).toEqual({ startDate: "2024-10-28", endDate: "2024-11-03" });
    expect(validReportDates(reportWeek("2024-02-29", today), today)).toBe(true);
    expect(validReportDates({ startDate: "2024-02-26", endDate: "2024-03-04" }, today)).toBe(false);
  });
  it("requests all time without a fabricated start, verifies the resolved period and preserves Admin and team scope", async () => {
    const scoped = { organizationId: "club-a", teamId: "team-a", period: "allTime" } as const;
    const lifetime = { ...report, ...scoped, startDate: "2023-02-01" };
    invoke.mockResolvedValue({ data: lifetime });
    await expect(getLeaderReport(scoped, true)).resolves.toBe(lifetime);
    expect(invoke).toHaveBeenCalledWith({ ...scoped, adminPreview: true });
    expect(() => checkReport({ ...lifetime, period: undefined }, scoped)).toThrow();
    expect(() => checkReport(lifetime, { ...query, teamId: scoped.teamId, startDate: lifetime.startDate })).toThrow();
    expect(() => checkReport({ ...lifetime, teamId: null }, scoped)).toThrow();
    for (const startDate of ["", "2026-02-30", "2099-01-01"]) {
      expect(() => checkReport({ ...lifetime, startDate }, scoped)).toThrow();
    }
  });
  it("requests only the explicitly scoped leader callable and checks the echo", async () => {
    invoke.mockResolvedValue({ data: report });
    await expect(getLeaderReport(query)).resolves.toBe(report);
    expect(callable).toHaveBeenCalledWith("getOrganizationLeaderReport", { timeout: 540_000 });
    expect(invoke).toHaveBeenCalledWith({ organizationId: "club-a", startDate: query.startDate, endDate: query.endDate });
    for (const patch of [{ organizationId: "other" }, { teamId: "team-a" }, { startDate: "2026-01-01" }, { endDate: "2026-12-09" }]) {
      expect(() => checkReport({ ...report, ...patch }, query)).toThrow();
    }
  });
  it("rejects incorrectly scoped embedded teams for a single-team request", () => {
    const scoped = { ...report, teamId: "team-a" };
    expect(checkReport(scoped, scoped)).toBe(scoped);
    expect(() => checkReport({ ...scoped, teamRows: [{ ...report.teamRows[0], teamId: null }] }, scoped)).toThrow();
    expect(() => checkReport({ ...scoped, coachActivity: { ...report.coachActivity, outreach: [{ ...coach, teamId: "other" }] } }, scoped)).toThrow();
  });
  it("only accepts complete named rosters within the requested team and permits older aggregate reports", () => {
    const scopedQuery = { ...query, teamId: "team-a" };
    const scoped = { ...report, teamId: "team-a", totals: { ...totals, roster: 1 } };
    expect(checkReport(scoped, scopedQuery)).toBe(scoped);
    expect(checkReport({ ...scoped, playerRows: [athlete] }, scopedQuery).playerRows).toEqual([athlete]);
    expect(() => checkReport({ ...report, playerRows: [athlete] }, query)).toThrow();
    expect(() => checkReport({ ...scoped, playerRows: [{ ...athlete, teamId: "other" }] }, scopedQuery)).toThrow();
    expect(() => checkReport({ ...scoped, playerRows: [] }, scopedQuery)).toThrow();
  });
  it("requires confirmation of the requested club and explicit preview role", async () => {
    const preview = { role: "admin-preview", organizationId: "club-a", organizationName: "Club A" };
    mockedCall.mockResolvedValueOnce(preview);
    await expect(getAdminLeaderPreviewAccess("club-a")).resolves.toEqual(preview);
    expect(mockedCall).toHaveBeenCalledWith("getOrganizationLeaderAccess", { organizationId: "club-a", adminPreview: true });
    for (const invalid of [{ ...preview, role: "leader" }, { ...preview, organizationId: "other" }]) {
      mockedCall.mockResolvedValueOnce(invalid);
      await expect(getAdminLeaderPreviewAccess("club-a")).rejects.toThrow();
    }
    mockedCall.mockResolvedValueOnce(preview);
    await expect(getOrganizationLeaderAccess()).rejects.toThrow();
    invoke.mockResolvedValueOnce({ data: report });
    await expect(getLeaderReport(query, true)).resolves.toBe(report);
    expect(invoke).toHaveBeenCalledWith({ organizationId: "club-a", startDate: query.startDate, endDate: query.endDate, adminPreview: true });
  });
  it("requests active profiles only on opt-in, with the same scope, dates and count as the report", async () => {
    const active = { displayName: "Sample Player", teamId: "team-a", activeMinutes: 0.01, lastActiveDate: query.startDate };
    const requested = { ...query, includeActivePlayers: true } as const;
    const data = { ...report, totals: { ...totals, activePlayers: 2 }, activePlayerRows: [active, { ...active, teamId: null }] };
    invoke.mockResolvedValue({ data });
    await expect(getLeaderReport(requested)).resolves.toBe(data);
    expect(invoke).toHaveBeenCalledWith({ organizationId: query.organizationId, startDate: query.startDate, endDate: query.endDate, includeActivePlayers: true });
    expect(() => checkReport(data, query)).toThrow();
    expect(() => checkReport(data, { ...requested, organizationId: "other" })).toThrow();
    expect(() => checkReport({ ...data, activePlayerRows: [active] }, requested)).toThrow();
    for (const invalid of [{ teamId: "other-team" }, { activeMinutes: 0 }, { activeMinutes: NaN }, { displayName: " " },
      { lastActiveDate: "2026-11-24" }, { lastActiveDate: "2026-12-02" }, { lastActiveDate: "yesterday" }]) {
      expect(() => checkReport({ ...data, activePlayerRows: [active, { ...active, ...invalid }] }, requested)).toThrow();
    }
    const team = { organizationId: query.organizationId, teamId: "team-a", period: "allTime", includeActivePlayers: true } as const;
    const teamData = { ...data, teamId: team.teamId, period: team.period, activePlayerRows: [active, { ...active, lastActiveDate: null }] };
    invoke.mockResolvedValueOnce({ data: teamData });
    await expect(getLeaderReport(team, true)).resolves.toBe(teamData);
    expect(invoke).toHaveBeenCalledWith({ ...team, adminPreview: true });
    expect(() => checkReport({ ...teamData, activePlayerRows: data.activePlayerRows }, team)).toThrow();
  });
  it("distinguishes legacy, unmeasured and empty activity lists", () => {
    const requested = { ...query, includeActivePlayers: true } as const;
    expect(checkReport(report, requested)).toBe(report);
    const missing = { ...report, totals: { ...totals, usageComplete: false, activePlayers: null }, activePlayerRows: null };
    expect(checkReport(missing, requested)).toBe(missing);
    expect(() => checkReport({ ...missing, activePlayerRows: [] }, requested)).toThrow();
    const empty = { ...report, totals: { ...totals, activePlayers: 0 }, activePlayerRows: [] };
    expect(checkReport(empty, requested)).toBe(empty);
  });
  it("retrieves player choices separately, without using club administration data", async () => {
    mockedCall.mockResolvedValueOnce({ organizationId: "other", players: [] });
    await expect(getRecoveryPlayers("club-a")).rejects.toThrow();
    mockedCall.mockResolvedValueOnce({ organizationId: "club-a", players: [] });
    await expect(getRecoveryPlayers("club-a")).resolves.toEqual([]);
    expect(mockedCall).toHaveBeenCalledWith("getOrganizationLeaderRecoveryPlayers", { organizationId: "club-a" });
  });
});

describe("organization leader evidence", () => {
  it("presents account sign-in separately from period activity and preserves duplicate names", () => {
    const players: TeamPlayerRow[] = [athlete,
      { ...athlete, displayName: "Same Name", activeMinutes: null, lastActiveDate: null,
        signIn: { status: "unknown", lastSignInAtMillis: null }, workoutsCompleted: null, workoutsStarted: null },
      { ...athlete, displayName: "Same Name", activeMinutes: 0, lastActiveDate: null,
        signIn: { status: "none", lastSignInAtMillis: null } },
      { ...athlete, displayName: "", activeMinutes: 0.01, signIn: { status: "unlinked", lastSignInAtMillis: null } }];
    const html = renderToStaticMarkup(<TeamPlayers report={{...report, teamId: "team-a", playerRows: players, totals: { ...totals, roster: 4 }}}/>);
    expect(html).toContain("Player activity for Team A");
    expect(html).toMatch(/<time dateTime="2026-12-03T00:30:00.000Z">Dec 2, 2026, 4:30 PM/);
    expect(html).toContain("12.5 min"); expect(html).toContain("2 completed"); expect(html).toContain("3 started");
    expect(html).toContain('dateTime="2026-11-26">Nov 26, 2026</time>');
    expect(html).toContain("Unnamed player"); expect(html).toContain("&lt;0.1 min");
    expect(html).toContain("No linked account"); expect(html).toContain("No recorded sign-in");
    expect(html.match(/scope="row">Same Name/g)).toHaveLength(2);
    expect(html).toContain(">0 min</strong>");
    expect(html.indexOf(">0 min</strong>")).toBeLessThan(html.indexOf("Tracking unavailable"));
    expect(html).toContain("Completions unavailable"); expect(html).toContain("Starts unavailable");
  });
  it("keeps legacy, empty and organization-wide roster states distinct", () => {
    const scoped = { ...report, teamId: "team-a" };
    expect(renderToStaticMarkup(<TeamPlayers report={scoped}/>)).toContain("Player activity is unavailable");
    expect(renderToStaticMarkup(<TeamPlayers report={{ ...scoped, playerRows: [], totals: { ...totals, roster: 0 } }}/>)).toContain("No players on this team");
    expect(renderToStaticMarkup(<TeamPlayers report={{ ...report, playerRows: [athlete] }}/>)).toBe("");
  });
  it("puts distinct sent players against the roster and separates confirmed deliveries and unavailable players", () => {
    const html = renderToStaticMarkup(<CoachActivity dates={query} rows={[coach]}/>);
    expect(html).toContain("9 of 12");
    expect(html).toContain("7 confirmed delivered");
    expect(html).toContain("9 of 12 rostered players contacted");
    expect(html).toContain('data-status="partial"');
    expect(html).toContain('data-label="Reminders"><strong>2</strong>');
    expect(html).toContain("Texts sent · 10");
    expect(html).toContain("Texts delivered · 8");
    expect(html).toContain("Missing contact · 2");
    expect(html).toContain("Opted out · 1");
    expect(html).toContain("4:15 PM");
  });
  it("labels prior sends and preserves the difference between zero, partial and unavailable coverage", () => {
    const html = (data: Partial<WeeklyOutreach>) => renderToStaticMarkup(<CoachActivity dates={query} rows={[{ ...coach, ...data }]}/>);
    expect(html({ sentPlayers: 0, deliveredPlayers: 0, lastSentAtMs: Date.parse("2026-11-18T00:00:00Z") })).toContain("Before selected period");
    expect(html({ sentPlayers: 0, deliveredPlayers: 0 })).toContain("0 of 12");
    expect(html({ sentPlayers: 0, deliveredPlayers: 0, coverage: "partial" })).not.toContain("0 of 12");
    expect(html({ coverage: "unavailable" })).toContain("Tracking unavailable");
    expect(html({ coverage: "unavailable", sentPlayers: null, deliveredPlayers: null })).not.toContain("9 of 12");
    expect(html({ coverage: "unavailable" })).toContain("At least 9 of 12");
    expect(html({ coverage: "partial", coverageStartDate: "2026-11-28" })).toContain("At least 9 of 12");
  });
  it("ranks only measured coaches, and keeps observed partial minutes separate", () => {
    const html = renderToStaticMarkup(<CoachRanking rows={[
      { coachUid: "a", coachName: "Coach A", coverage: "complete", activeMinutes: 10 },
      { coachUid: "b", coachName: "Coach B", coverage: "partial", activeMinutes: 25 },
      { coachUid: "c", coachName: "Coach C", coverage: "complete", activeMinutes: 15 },
      { coachUid: "d", coachName: "Coach D", coverage: "unavailable", activeMinutes: null },
    ]}/>);
    expect(html.indexOf("Coach C")).toBeLessThan(html.indexOf("Coach A"));
    expect(html.indexOf("Coach B")).toBeGreaterThan(html.indexOf("</ol>"));
    expect(html).toContain("25 min observed");
    expect(html).toContain("Tracking unavailable");
  });
  it("shows organization totals and unassigned players and qualifies incomplete usage", () => {
    const html = renderToStaticMarkup(<TeamActivity rows={[...report.teamRows, { ...totals, teamId: null, teamName: "Unassigned" }]} clubTotals={totals} onTeam={() => {}}/>);
    expect(html).toContain("8 of 12 (67%)");
    expect(html).toContain("10 of 12 (83%)");
    expect(html).toContain("Organization total"); expect(html).toContain("Unassigned players");
    const absent = renderToStaticMarkup(<TeamActivity rows={[{ ...report.teamRows[0], collectedPlayers: 0, activePlayers: 0 }]} onTeam={() => {}}/>);
    expect(absent).toMatch(/data-label="Player activity"><strong>Unavailable/);
  });
  it("leads with the supplied total and previews the highest and lowest measured roster shares", () => {
    const teams = [
      { teamId: "c", teamName: "C", roster: 3, activePlayers: 1 },
      { teamId: "d", teamName: "D", roster: 9, activePlayers: 3 },
      { teamId: "a", teamName: "A", roster: 1000, activePlayers: 331 },
      { teamId: "b", teamName: "B", roster: 4, activePlayers: 0 },
      { teamId: "e", teamName: "E", roster: 8, activePlayers: 0, collectedPlayers: 0 },
      { teamId: "f", teamName: "F", roster: 0, activePlayers: 0, collectedPlayers: 0 },
      { teamId: null, teamName: "Unassigned", roster: 2, activePlayers: 2 },
    ].map(data => ({ ...totals, collectedPlayers: data.roster, ...data }));
    const html = renderToStaticMarkup(<TeamActivity rows={teams} clubTotals={totals} onTeam={() => {}}/>);
    const [preview, expanded] = html.split('<details class="leader-team-disclosure">');
    expect(preview.indexOf("Organization total")).toBeLessThan(preview.indexOf("Highest engagement"));
    expect(preview).toContain("8 of 12 (67%)");
    expect(preview).toMatch(/Highest engagement.*2 teams tied.*?>C<.*1 of 3 \(33%\) active/);
    expect(preview).toMatch(/Lowest engagement.*?>B<.*0 of 4 \(0%\) active/);
    expect(preview).not.toContain("Unassigned players");
    expect(expanded).toContain("<summary>All 6 teams</summary>");
    expect([...expanded.matchAll(/class="leader-team-link">([A-F])</g)].map(match => match[1])).toEqual(["C", "D", "A", "B", "E", "F"]);
    expect(expanded).toContain("Engagement unavailable");
    expect(expanded).toContain("No rostered players");
    expect(expanded).toContain("Unassigned players");
  });
  it("handles tied, unrankable and single-team reports without claiming misleading extremes", () => {
    const selection = (rows: TeamMetrics[], clubTotals?: Metrics) => renderToStaticMarkup(<TeamActivity rows={rows} clubTotals={clubTotals} onTeam={() => {}}/>);
    const team = report.teamRows[0];
    const tied = selection([team, { ...team, teamId: "b", teamName: "B" }], totals);
    expect(tied).toContain("Tied engagement");
    expect(tied).not.toContain("Lowest engagement");
    expect(selection([{ ...team, usageComplete: false }], totals)).toContain("Engagement rankings are unavailable");
    const single = selection([team]);
    expect(single).toContain(team.teamName);
    expect(single).not.toContain("Organization total");
    expect(single).not.toContain("<details");
  });
  it("keeps known unavailability and missing eligibility history visible on the same row", () => {
    const html = renderToStaticMarkup(<CoachActivity dates={query} rows={[{ ...coach, unavailablePlayers: 2, eligibilityUnknownPlayers: 1 }]}/>);
    expect(html).toContain("Missing contact · 2");
    expect(html).toContain("1 with unknown eligibility");
  });
  it("distinguishes unavailable sources from a genuine empty coach list and hides incomplete metrics", () => {
    const outreach = renderToStaticMarkup(<CoachActivity dates={query} rows={[]} unavailable/>);
    expect(outreach).toContain("Coach outreach is unavailable");
    expect(outreach).not.toContain("No coach assignments");
    const time = renderToStaticMarkup(<CoachRanking rows={[]} unavailable/>);
    expect(time).toContain("Coach time tracking is unavailable");
    const incomplete = { ...report.teamRows[0], usageComplete: false, workoutsComplete: false };
    const html = renderToStaticMarkup(<TeamActivity rows={[incomplete]} onTeam={() => {}}/>);
    expect(html).not.toContain("8 of 12"); expect(html).not.toContain("7 completed");
    expect(html).toContain("Unavailable");
  });
  it("exposes each observed interval when coverage and assignment histories have gaps", () => {
    const spans = [{ startDate: "2026-11-25", endDate: "2026-11-26" }, { startDate: "2026-11-29", endDate: "2026-12-01" }];
    const html = renderToStaticMarkup(<CoachActivity dates={query} rows={[{ ...coach, coverage: "partial", coverageRanges: spans, assignmentRanges: spans }]}/>);
    expect(html).toContain("Partial tracking · 2 intervals");
    expect(html).toContain("Assignment observed · 2 intervals");
    expect(html).toContain("Nov 25, 2026 – Nov 26, 2026"); expect(html).toContain("Nov 29, 2026 – Dec 1, 2026");
    expect(html).not.toContain("Nov 25, 2026 – Dec 1, 2026");
  });
});
