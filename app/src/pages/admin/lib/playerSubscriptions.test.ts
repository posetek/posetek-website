import { beforeEach, describe, expect, it, vi } from "vitest";
import { eligibleFor, inCurrentRoster, loadSubscriptions, readSubscriptions, subscriptionError, subscriptionLabel, updateSubscriptions,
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

  it("blocks mixed plans, duplicates, missing, oversized and stale selections", async () => {
    for (const rows of [[], [free, paid], [free, free], [free, full], Array.from({ length: 21 }, (_, i) => ({ ...free, playerId: "p" + i }))]) {
      await expect(updateSubscriptions("grant", rows, "admin")).rejects.toThrow();
    }
    await expect(updateSubscriptions("remove", [free], "admin")).rejects.toThrow();
    await expect(updateSubscriptions("grant", [free], "prior-admin")).rejects.toThrow();
    expect(fixture.callable).not.toHaveBeenCalled();
  });

  it("keeps Stripe and shared access read-only even when the effective tier is Free", () => {
    for (const status of ["active", "trialing", "past_due", "canceling", "billing", "club", "group", "group_expired", "unlinked", "unavailable"] as const) {
      expect(eligibleFor("grant", { ...free, status })).toBe(false);
      expect(eligibleFor("remove", { ...full, status })).toBe(false);
    }
    expect(subscriptionLabel({ ...paid, status: "past_due", tier: "free" })).toEqual({ title: "Free", detail: "Payment past due" });
    expect(subscriptionLabel(full)).toEqual({ title: "Full", detail: "Complimentary" });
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
  });
});
