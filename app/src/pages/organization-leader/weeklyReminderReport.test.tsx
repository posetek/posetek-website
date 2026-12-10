import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CoachActivity } from "./LeaderActivity";
import { StaffTests } from "./WeeklyReminders";
import { getWeeklyReminders, getReminderHistory, type WeeklyOutreach } from "./weeklyReminderReport";

const { invoke, callable } = vi.hoisted(() => {
  const invoke = vi.fn();
  return { invoke, callable: vi.fn(() => invoke) };
});
vi.mock("../../lib/firebase", () => ({ cloud: { httpsCallable: callable }, auth: { currentUser: { uid: "reviewer" } } }));
vi.mock("../../lib/organization-data", () => ({ clubCall: vi.fn() }));

const scope = { organizationId: "club", teamId: "team", weekStart: "2026-12-07" };
const row: WeeklyOutreach = {
  coachName: "Coach A", teamName: "Academy", teamId: scope.teamId, coachUid: "coach",
  coverage: "complete", sentPlayers: 15, deliveredPlayers: 12, rosterPlayers: 17, weeklyStatus: "partial",
  reminderCount: 2, textsSent: 20, textsDelivered: 18, missingContactPlayers: 1, optedOutPlayers: 1,
  unavailablePlayers: 2, lastSentAtMs: Date.parse("2026-12-07T20:00:00Z"),
};
const staff = {
  id: "staff", coachName: "Coach A", teamId: scope.teamId, teamName: "Academy",
  status: "sent" as const, atMs: Date.parse("2026-12-08T21:30:00Z"), body: "Staff only <example>",
};
const weekly = { ...scope, weekEnd: "2026-12-13", asOfMillis: Date.parse("2026-12-09T18:00:00Z"), coachActivity: { outreach: [row] }, staffTests: [staff] };
const history = { ...scope, historyCoachUid: row.coachUid };

beforeEach(() => vi.clearAllMocks());

describe("shared coach outreach", () => {
  it("uses the scoped leader read and opts into Admin authorization only for Admin", async () => {
    invoke.mockResolvedValue({ data: weekly });
    expect(await getWeeklyReminders(scope)).toEqual(weekly);
    expect(await getWeeklyReminders({ ...scope, adminPreview: true })).toEqual(weekly);
    expect(callable).toHaveBeenCalledWith("getOrganizationLeaderReport", { timeout: 540_000 });
    expect(invoke.mock.calls).toEqual([[{ ...scope, remindersOnly: true }], [{ ...scope, remindersOnly: true, adminPreview: true }]]);
  });
  it("requests all authorized teams without sending an empty team ID", async () => {
    invoke.mockResolvedValue({ data: { ...weekly, teamId: null } });
    await getWeeklyReminders({ ...scope, teamId: null });
    expect(invoke).toHaveBeenCalledWith({ organizationId: scope.organizationId, remindersOnly: true, weekStart: scope.weekStart });
  });
  it.each([
    { organizationId: "another" }, { teamId: "another" }, { weekStart: "2026-11-30" }, { weekEnd: "2026-12-11" },
    { coachActivity: { outreach: [{ ...row, teamId: "another" }] } }, { staffTests: [{ ...staff, teamId: "another" }] },
  ])("rejects a mismatched report or child scope %o", async patch => {
    invoke.mockResolvedValue({ data: { ...weekly, ...patch } });
    await expect(getWeeklyReminders(scope)).rejects.toThrow();
  });
  it("never requests an invalid week or unscoped history", async () => {
    await expect(getWeeklyReminders({ ...scope, weekStart: "2026-12-09" })).rejects.toThrow();
    await expect(getReminderHistory({ ...history, teamId: "" })).rejects.toThrow();
    expect(invoke).not.toHaveBeenCalled();
  });
  it("requires history for the same coach, club, team and week on every page", async () => {
    const page = { ...history, messages: [{ id: "message", atMs: row.lastSentAtMs, status: "sent", body: "As sent", textsSent: 1, textsDelivered: 0 }], nextCursor: "next" };
    invoke.mockResolvedValue({ data: page });
    expect(await getReminderHistory({ ...history, adminPreview: true }, "first")).toEqual(page);
    expect(invoke).toHaveBeenCalledWith({ ...history, adminPreview: true, cursor: "first", remindersOnly: true });
    for (const patch of [{ historyCoachUid: "other" }, { teamId: "other" }, { organizationId: "other" }, { weekStart: "2026-11-30" }, { nextCursor: "first" }]) {
      invoke.mockResolvedValue({ data: { ...page, ...patch } });
      await expect(getReminderHistory(history, "first")).rejects.toThrow();
    }
  });
  it("keeps staff text outside family totals and uses plain, escaped content", () => {
    const html = renderToStaticMarkup(<StaffTests tests={[staff]}/>);
    expect(html).toContain("Staff test");
    expect(html).toContain("Staff only &lt;example&gt;");
    expect(html).toContain("1:30 PM PT");
    expect(html).not.toContain("rostered players contacted");
    expect(renderToStaticMarkup(<StaffTests tests={[]}/>)).toBe("");
  });
  it("shows the measured weekly result, separating incomplete tracking from zero and full", () => {
    const html = (patch: Partial<WeeklyOutreach>) => renderToStaticMarkup(<CoachActivity rows={[{ ...row, ...patch }]} dates={{startDate: scope.weekStart, endDate: weekly.weekEnd}}/>);
    expect(html({})).toContain("15 of 17 rostered players contacted");
    expect(html({})).toContain('data-status="partial"');
    expect(html({ sentPlayers: 17, weeklyStatus: "complete" })).toContain('data-status="complete"');
    expect(html({ sentPlayers: 0, weeklyStatus: "none" })).toContain('data-status="none"');
    expect(html({ sentPlayers: 0, rosterPlayers: 0, weeklyStatus: "empty" })).toContain("No players");
    expect(html({ coverage: "partial", sentPlayers: 17, weeklyStatus: "unknown" })).toContain('data-status="unknown"');
    expect(html({ coverage: "unavailable", sentPlayers: 0, weeklyStatus: "unknown" })).not.toContain("0 of 17");
    expect(html({ coverage: "complete", sentPlayers: 0, weeklyStatus: "unknown" })).not.toContain("0 of 17");
    expect(html({ coverage: "complete", sentPlayers: 0, weeklyStatus: "unknown" })).toContain("Tracking unavailable");
  });
});
