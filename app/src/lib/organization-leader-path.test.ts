import { describe, expect, it } from "vitest";
import { LEADER_SECTIONS } from "../pages/organization-leader/leaderSections";
import { adminLeaderDashboardPath, ORGANIZATION_LEADER_PATH, readAdminLeaderOrganization, readLeaderNavigation, leaderNavigationSearch, readLeaderReportPreset } from "./organization-leader-path";

describe("organization leader links", () => {
  it("keeps the shared sign-in address independent of the administrator's selected organization", () => {
    expect(ORGANIZATION_LEADER_PATH).toBe("/organization/leader");
    const preview = new URL(adminLeaderDashboardPath("Vacaville_2026-u14"), "https://example.test");
    expect(preview.pathname).toBe(ORGANIZATION_LEADER_PATH);
    expect(readAdminLeaderOrganization(preview.search)).toBe("Vacaville_2026-u14");
  });

  it.each(["", "?organizationId=", "?orgId=club", "?organizationId=club&organizationId=another", "?organizationId=a%2Fb", "?organizationId=%20club", `?organizationId=${"a".repeat(129)}`])(
    "requires a single valid organization ID (%s)", search => expect(readAdminLeaderOrganization(search)).toBeNull(),
  );
});

describe("schedule navigation", () => {
  const today = "2026-12-16";
  const source = "?organizationId=club-a&period=all&view=schedule&week=2026-12-16&teamId=U13-a&day=wed";

  it("opens a shared week and team, drops an earlier link's weekday and writes a canonical Monday within the same URL context", () => {
    const read = readLeaderNavigation(source, today, true);
    expect(read).toEqual({ view: "schedule", teamId: "U13-a", weekStart: "2026-12-14" });
    const next = leaderNavigationSearch(source, { ...read, weekStart: "2026-12-21" });
    expect(readLeaderNavigation(next, today, true)).toEqual({ ...read, weekStart: "2026-12-21" });
    expect(new URLSearchParams(next).get("organizationId")).toBe("club-a");
    expect(new URLSearchParams(next).get("period")).toBe("all");
    expect(new URLSearchParams(next).has("day")).toBe(false);
    expect(leaderNavigationSearch(next, read)).toBe(source.replace("12-16", "12-14").replace("&day=wed", ""));
    expect(leaderNavigationSearch(source, read)).toBe(source.replace("12-16", "12-14").replace("&day=wed", ""));
    expect(readLeaderNavigation(source.replace("organizationId=club-a&", ""), today)).toEqual(read);
  });

  it("keeps one week parameter for both layouts, so a resize or a month step never needs another field", () => {
    const december = readLeaderNavigation("?view=schedule&week=2026-11-30", today);
    expect(december.weekStart).toBe("2026-11-30");
    expect(leaderNavigationSearch("", { ...december, weekStart: "2027-01-04" })).toBe("?view=schedule&week=2027-01-04");
  });

  it("clears only the departed schedule's fields when changing tab or clearing a filter", () => {
    const read = readLeaderNavigation(source, today);
    const after = new URLSearchParams(leaderNavigationSearch(source, { ...read, teamId: null }));
    expect([...after.keys()]).toEqual(["organizationId", "period", "view", "week"]);
    const away = new URLSearchParams(leaderNavigationSearch(source, { ...read, view: "coaches" }));
    expect([...away.entries()]).toEqual([["organizationId", "club-a"], ["period", "all"], ["view", "coaches"], ["teamId", "U13-a"]]);
  });

  it("handles a missing, malformed, or ambiguous filter without changing the requested organization", () => {
    for (const query of ["?view=schedule", "?view=schedule&week=not-a-date&teamId=a%2Fb&day=xxx",
      "?view=schedule&week=2027-01-01&week=2027-01-02&day=tue&day=wed&teamId=a&teamId=b"]) {
      expect(readLeaderNavigation(query, today)).toEqual({ view: "schedule", weekStart: "2026-12-14", teamId: null });
    }
    expect(readLeaderNavigation("?view=recovery", today, true).view).toBe("schedule");
  });

  it("opens on this week's calendar when the address names no tab, with Overview as the named second tab", () => {
    expect(LEADER_SECTIONS.map(section => section.id)).toEqual(["schedule", "overview", "coaches", "recovery"]);
    for (const query of ["", "?organizationId=club-a", "?view=", "?view=unknown", "?view=overview&view=coaches"]) {
      expect(readLeaderNavigation(query, today), query).toEqual({ view: LEADER_SECTIONS[0].id, weekStart: "2026-12-14", teamId: null });
    }
    const landing = "?organizationId=club-a";
    expect(leaderNavigationSearch(landing, readLeaderNavigation(landing, today))).toBe("?organizationId=club-a&view=schedule&week=2026-12-14");
    const overview = readLeaderNavigation("?view=overview&teamId=U13-a&week=2026-12-14", today);
    expect(overview.view).toBe("overview");
    expect(leaderNavigationSearch("?view=schedule&week=2026-12-14&teamId=U13-a", overview)).toBe("?view=overview&teamId=U13-a");
    expect(readLeaderNavigation(leaderNavigationSearch("", overview), today).view).toBe("overview");
  });

  it("honors only unambiguous report presets carried through schedule navigation", () => {
    const query = leaderNavigationSearch(source, { ...readLeaderNavigation(source, today), view: "overview" });
    expect(readLeaderReportPreset(query)).toBe("all");
    expect(readLeaderReportPreset("?period=last7")).toBe("last7");
    expect(readLeaderReportPreset("?period=all&period=last7")).toBeNull();
    expect(readLeaderReportPreset("?period=arbitrary")).toBeNull();
  });

  it("round-trips a filtered schedule through the administrator's validated sign-in return address", () => {
    const path = adminLeaderDashboardPath("club-a", source + "&irrelevant=x");
    expect(path).toBe("/organization/leader?organizationId=club-a&period=all&view=schedule&teamId=U13-a&week=2026-12-14");
    expect(adminLeaderDashboardPath("club-a", "?view=recovery")).toBe("/organization/leader?organizationId=club-a");
    expect(adminLeaderDashboardPath("club-a")).toBe("/organization/leader?organizationId=club-a");
    expect(adminLeaderDashboardPath("club-a", "?teamId=U13-a&period=last7")).toBe("/organization/leader?organizationId=club-a&period=last7&teamId=U13-a");
    expect(adminLeaderDashboardPath("club-a", "?view=overview&teamId=U13-a")).toBe("/organization/leader?organizationId=club-a&view=overview&teamId=U13-a");
  });
});
