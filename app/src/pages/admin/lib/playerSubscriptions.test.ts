import { beforeEach, describe, expect, it, vi } from "vitest";
import { canChangeAccess, eligibleFor, grantDateBounds, grantExpiryMillis, inCurrentRoster, loadSubscriptions, readSubscriptions, subscriptionDate, subscriptionError, subscriptionLabel, updateSubscriptions,
  type PlayerSubscription } from "./playerSubscriptions";

const fixture = vi.hoisted(() => ({ auth: { currentUser: { uid: "admin" } }, callable: vi.fn(), send: vi.fn() }));
vi.mock("../../../lib/firebase", () => ({ auth: fixture.auth, cloud: { httpsCallable: fixture.callable } }));

const free: PlayerSubscription = { playerId: "p1", organizationId: "club", teamId: "team", status: "free", tier: "free", revision: "a".repeat(64), untilMillis: null };
const full: PlayerSubscription = { ...free, status: "complimentary", tier: "full", revision: "b".repeat(64) };
const paid: PlayerSubscription = { ...full, playerId: "p2", status: "active", revision: null };

beforeEach(() => {
  fixture.auth.currentUser = { uid: "admin" };
  fixture.send.mockReset();
  fixture.callable.mockReset().mockReturnValue(fixture.send);
});

describe("player subscription review", () => {
  it("matches the exact response by player ID, independent of order", async () => {
    fixture.send.mockResolvedValue({ data: { players: [paid, free] } });
    const result = await loadSubscriptions(["p1", "p2"]);
    expect(fixture.callable).toHaveBeenCalledWith("getAdminPlayerSubscriptions");
    expect(fixture.send).toHaveBeenCalledWith({ playerIds: ["p1", "p2"] });
    expect(result.get("p1")).toEqual(free);
    expect(result.get("p2")).toEqual(paid);
  });

  it("refuses partial, duplicate, wrong-account and contradictory results", () => {
    for (const players of [[free], [free, free], [free, { ...paid, playerId: "other" }], [free, null],
      [paid, { ...free, status: "unrecognized" }], [paid, { ...free, revision: null }],
      [paid, { ...free, teamId: undefined }], [paid, { ...free, organizationId: false }],
      [free, { ...paid, planInterval: "week" }], [paid, { ...free, planInterval: "year" }],
      [paid, { ...free, tier: "full" }], [free, { ...paid, revision: free.revision }],
      [free, { ...paid, untilMillis: Number.MAX_SAFE_INTEGER }]]) {
      expect(() => readSubscriptions({ players }, ["p1", "p2"])).toThrow();
    }
  });

  it("checks every editable player's current membership against the displayed roster", () => {
    expect(inCurrentRoster(free, { organizationId: "club", teamId: "team" })).toBe(true);
    expect(inCurrentRoster(full, { organizationId: "club", teamId: null })).toBe(false);
    expect(inCurrentRoster(free, { organizationId: "other", teamId: "team" })).toBe(false);
    expect(inCurrentRoster({ ...free, organizationId: null, teamId: null }, { organizationId: null, teamId: null })).toBe(true);
  });

  it("sends only reviewed player IDs and revisions and verifies both directions", async () => {
    fixture.send.mockResolvedValueOnce({ data: { players: [full] } }).mockResolvedValueOnce({ data: { players: [free] } });
    await updateSubscriptions("grant", [free], "admin");
    await updateSubscriptions("remove", [full], "admin");
    expect(fixture.callable).toHaveBeenCalledWith("updateAdminPlayerSubscriptions");
    expect(fixture.send.mock.calls).toEqual([
      [{ action: "grant", players: [{ playerId: "p1", revision: free.revision }] }],
      [{ action: "remove", players: [{ playerId: "p1", revision: full.revision }] }],
    ]);
    fixture.send.mockResolvedValue({ data: { players: [free] } });
    await expect(updateSubscriptions("grant", [free], "admin")).rejects.toThrow();
  });

  it("uses the last local millisecond of the chosen day, including today and daylight saving transitions", () => {
    const now = new Date(2028, 1, 29, 12).getTime();
    const { min, max } = grantDateBounds(new Date(now));
    expect(min).toBe("2028-02-29");
    expect(grantExpiryMillis(min, now)).toBe(new Date(2028, 2, 1).getTime() - 1);
    expect(grantExpiryMillis(max, now)).not.toBeNull();
    expect(grantExpiryMillis("2028-03-12", now)).toBe(new Date(2028, 2, 13).getTime() - 1);
    expect(grantExpiryMillis("2028-11-05", now)).toBe(new Date(2028, 10, 6).getTime() - 1);
    for (const value of ["", "2028-02-28", "2029-02-29", "2028-04-31", "03/12/2028", "2100-01-01"]) {
      expect(grantExpiryMillis(value, now)).toBeNull();
    }
  });

  it("sends and verifies the same expiry for every new grant", async () => {
    const untilMillis = new Date(2040, 6, 21).getTime() - 1;
    const rows = [free, { ...free, playerId: "other" }];
    const players = rows.map(({ playerId }) => ({ ...full, playerId, untilMillis }));
    fixture.send.mockResolvedValueOnce({ data: { players } });
    await updateSubscriptions("grant", rows, "admin", untilMillis);
    expect(fixture.send).toHaveBeenCalledWith({ action: "grant", untilMillis,
      players: rows.map(({ playerId, revision }) => ({ playerId, revision })) });
    fixture.send.mockResolvedValue({ data: { players: [players[0], { ...players[1], untilMillis: null }] } });
    await expect(updateSubscriptions("grant", rows, "admin", untilMillis)).rejects.toThrow("expiry");
    await expect(updateSubscriptions("grant", rows, "admin")).rejects.toThrow("expiry");
  });

  it("never treats malformed dates as indefinite access or sends a date with removal", async () => {
    for (const value of [NaN, 0, Date.now() - 1, Date.now() + 10000.5, Date.UTC(2100, 0, 1)]) {
      await expect(updateSubscriptions("grant", [free], "admin", value)).rejects.toThrow("expiry");
    }
    await expect(updateSubscriptions("remove", [full], "admin", Date.now() + 100000)).rejects.toThrow("expiry");
    expect(fixture.send).not.toHaveBeenCalled();
    expect(subscriptionError({ details: { reason: "invalid-expiry" } })).toContain("expiry date");
  });

  it("blocks mixed plans, duplicates, missing, oversized and stale selections", async () => {
    for (const rows of [[], [free, paid], [free, free], [free, full], Array.from({ length: 21 }, (_, i) => ({ ...free, playerId: "p" + i }))]) {
      await expect(updateSubscriptions("grant", rows, "admin")).rejects.toThrow();
    }
    await expect(updateSubscriptions("remove", [free], "admin")).rejects.toThrow();
    await expect(updateSubscriptions("grant", [free], "prior-admin")).rejects.toThrow();
    expect(fixture.callable).not.toHaveBeenCalled();
  });

  it("keeps Stripe and shared access read-only even when the effective tier is Free", () => {
    expect(canChangeAccess(free)).toBe(true);
    expect(canChangeAccess(full)).toBe(true);
    for (const status of ["active", "trialing", "past_due", "canceling", "billing", "club", "group", "group_expired", "unlinked", "unavailable"] as const) {
      expect(canChangeAccess({ ...free, status })).toBe(false);
      expect(eligibleFor("grant", { ...free, status })).toBe(false);
      expect(eligibleFor("remove", { ...full, status })).toBe(false);
    }
    expect(subscriptionLabel({ ...paid, status: "past_due", tier: "free" })).toEqual({ title: "Free", detail: "Payment past due" });
    expect(subscriptionLabel(full)).toEqual({ title: "Full", detail: "Complimentary" });
  });

  it("shows the recorded plan and distinguishes renewal, trial and actual expiry dates", () => {
    const untilMillis = new Date(2027, 3, 14, 12).getTime();
    expect(subscriptionLabel({ ...paid, planInterval: "month" }).detail).toBe("Paid · Monthly");
    expect(subscriptionLabel({ ...paid, planInterval: "year" }).detail).toBe("Paid · Annual");
    expect(subscriptionDate({ ...paid, untilMillis })).toBe("Renews Apr 14, 2027");
    expect(subscriptionDate({ ...paid, untilMillis, status: "trialing" })).toBe("Trial ends Apr 14, 2027");
    expect(subscriptionDate({ ...paid, untilMillis, status: "canceling" })).toBe("Expires Apr 14, 2027");
    expect(subscriptionDate({ ...full, untilMillis })).toBe("Expires Apr 14, 2027");
    expect(subscriptionDate({ ...paid, untilMillis, status: "club" })).toBe("Paid through Apr 14, 2027");
    expect(subscriptionDate({ ...paid, untilMillis: null, status: "club" })).toBe("No expiry");
    expect(subscriptionDate({ ...paid, untilMillis: 0, status: "group_expired" })).toBe("Ended");
    expect(subscriptionDate(paid)).toBe("Date unavailable");
    expect(subscriptionDate(full)).toBe("No expiry");
    expect(subscriptionDate(free)).toBe("No expiry");
  });

  it("drops late results and keeps raw provider details out of errors", async () => {
    fixture.send.mockImplementation(async () => {
      fixture.auth.currentUser = { uid: "other" };
      return { data: { players: [free] } };
    });
    await expect(loadSubscriptions(["p1"])).rejects.toThrow("Couldn’t load subscription statuses");
    expect(subscriptionError(new Error("private upstream details"), [])).not.toContain("private");
    expect(subscriptionError({ code: "functions/aborted" }, [])).toContain("select the players again");
  });

  it("explains a blocked save using only names from this selection", () => {
    const selected = [{ name: "Sam", access: free }];
    const conflict = { details: { reason: "stripe-billing", playerId: "p1" } };
    expect(subscriptionError(conflict, selected)).toContain("Sam");
    expect(subscriptionError(conflict, [])).not.toContain("p1");
    expect(subscriptionError({ details: { reason: "stripe-unavailable" } }, selected)).toContain("No changes were made");
    const missing = { code: "functions/failed-precondition", details: { reason: "stripe-customer-missing", playerId: "p1" } };
    expect(subscriptionError(missing, selected)).toContain("saved Stripe customer for Sam no longer exists");
    expect(subscriptionError(missing, [])).toContain("a selected player");
    expect(subscriptionError(missing, [])).not.toContain("p1");
  });
});
