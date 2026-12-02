import { describe, expect, it } from "vitest";
import { coachPlannerReturn, coachWorkspacePath, organizationCoachPath, staffPlannerReturn } from "./coach-navigation";
describe("one coaching destination", () => {
  it("opens the Vacaville coach report from Organization using only teams in the confirmed club", () => {
    const club = "vacaville-united-soccer-club";
    const organization = { id: club, name: "Vacaville", schemaVersion: 2 };
    const team = { id: "first-team", name: "First team", organizationId: club, coachUIDs: [], playerIds: [] };
    const context = { organization, teams: [team, { ...team, id: "other-team", organizationId: "other" }] };
    const report = "/coach-report?orgId=" + club;
    expect(organizationCoachPath(context, club, team.id)).toBe(report + "&teamId=first-team");
    expect(organizationCoachPath(context, club)).toBe(report);
    expect(organizationCoachPath(context, club, "removed-team")).toBe(report);
    expect(organizationCoachPath(context, club, "other-team")).toBe(report);
    expect(organizationCoachPath({ organization: { ...organization, id: "other" }, teams: [] }, club, "another-team"))
      .toBe("/insights?orgId=other&teamId=another-team");
    expect(organizationCoachPath({ organization: null, teams: [] }, club)).toBe("/insights?orgId=" + club);
  });
  it("maps legacy team and athlete links without losing reporting or community state", () => {
    const url = new URL(coachWorkspacePath("?team=A&athlete=P&weeks=4&activity=post&from=dashboard"), "https://posetek.net");
    expect(url.pathname).toBe("/insights");
    expect(Object.fromEntries(url.searchParams)).toEqual({teamId:"A",playerId:"P",view:"player",weeks:"4",activity:"post"});
  });
  it("preserves the exact authorized workspace return selection", () => {
    const path = "/insights?orgId=O&teamId=T&playerId=P&view=player&page=2";
    expect(coachPlannerReturn("?returnTo="+encodeURIComponent(path))).toBe(path);
    expect(staffPlannerReturn("?returnTo="+encodeURIComponent(path))).toBe(path);
  });
  it("keeps manager planner entry on Organization when no coach workspace return was supplied", () => {
    expect(staffPlannerReturn("?orgId=club&teamId=team&players=player")).toBe("/organization?orgId=club&teamId=team");
    expect(staffPlannerReturn("?orgId=club&returnTo=https%3A%2F%2Fexample.test")).toBe("/organization?orgId=club");
  });
  it.each(["https://example.test/insights", "//example.test/insights", "/admin", "/insights/../admin", "/insights?returnTo=https://example.test"])("does not create an external planner redirect from %s", value => {
    const result = coachPlannerReturn("?teamId=T&returnTo="+encodeURIComponent(value));
    expect(new URL(result,"https://posetek.net").origin).toBe("https://posetek.net");
    expect(new URL(result,"https://posetek.net").pathname).toBe("/insights");
  });
});
