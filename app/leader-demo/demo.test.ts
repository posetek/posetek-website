import { describe, expect, it, vi } from "vitest";
import { organizationId, teams } from "./club";
import { weeklyReport, messageHistory } from "./outreach";
import { makeReport } from "./report";
import { makeSchedule } from "./schedule";
import { simulateRecovery } from "./recovery";
import { accessLinkText } from "./links";

const weekStart = "2026-12-14";
const now = Date.parse("2026-12-16T21:00:00Z");
const scope = { organizationId, teamId: null, weekStart };

describe("standalone club demonstration", () => {
  it("distinguishes repeats, texts, deliveries and unique roster coverage", ({ onTestFinished }) => {
    vi.spyOn(Date, "now").mockReturnValue(now);
    onTestFinished(() => { vi.restoreAllMocks(); });
    const rows = weeklyReport(scope, now).coachActivity.outreach;
    expect(rows[0]).toMatchObject({ reminderCount: 2, textsSent: 30, textsDelivered: 27,
      sentPlayers: 15, rosterPlayers: 17, weeklyStatus: "partial" });
    expect(rows[1].weeklyStatus).toBe("complete");
    expect(rows[2].weeklyStatus).toBe("none");
    expect(rows[4]).toMatchObject({ sentPlayers: 9, rosterPlayers: 12, missingContactPlayers: 2, optedOutPlayers: 1 });
    for (const row of rows) {
      const { messages } = messageHistory({ ...scope, teamId: row.teamId, historyCoachUid: row.coachUid });
      expect(messages.length).toBe(row.reminderCount);
      expect(messages.reduce((sum, m) => sum + m.textsSent, 0)).toBe(row.textsSent);
      if (messages.length) expect(messages[0].atMs).toBe(row.lastSentAtMs);
    }
  });

  it("reconciles the same players and workouts in the club, team and calendar", () => {
    const range = { organizationId, teamId: null, startDate: weekStart, endDate: "2026-12-16", includeActivePlayers: true } as const;
    const club = makeReport(range);
    expect(club.totals.roster).toBe(78);
    expect(club.activePlayerRows?.length).toBe(club.totals.activePlayers);
    expect(club.daily?.reduce((sum, d) => sum + d.workoutsCompleted!, 0)).toBe(club.totals.workoutsCompleted);
    for (const team of teams) {
      const report = makeReport({ ...range, teamId: team.id });
      expect(report.playerRows?.length).toBe(team.players.length);
      expect(club.teamRows.find(row => row.teamId === team.id)).toMatchObject(report.totals);
      const schedule = makeSchedule({ ...scope, teamId: team.id });
      expect(schedule.teams.map(t => t.id)).toEqual([team.id]);
      expect(schedule.teams[0].events.find(e => e.kind === "thirdDay")?.workouts?.length).toBeGreaterThan(0);
    }
  });

  it("keeps recovery examples on the demo origin and refuses unknown operations", () => {
    const link = { activationUrl: "https://demo.example.test/?sample=recovery", grantId: "demo", code: "DEMO-1",
      email: "player@example.test", accountMode: "existing", purpose: "account_recovery", expiresAtMillis: now } as const;
    expect(accessLinkText(link, "link")).toBe(link.activationUrl);
    expect(accessLinkText(link, "instructions")).toContain(link.activationUrl);
    expect(() => simulateRecovery("unsupported", { playerId: teams[0].players[0].id })).toThrow();
  });
});
