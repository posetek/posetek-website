import { beforeEach, describe, expect, it, vi } from "vitest";
import { existingClientError, launchPlan, loadGroupPlans, saveGroupPlan } from "./existingClients";
import { NO_END_MILLIS } from "./playerSubscriptions";

const fixture = vi.hoisted(() => ({ auth: { currentUser: { uid: "admin" } }, callable: vi.fn(), send: vi.fn() }));
vi.mock("../../../lib/firebase", () => ({ auth: fixture.auth, cloud: { httpsCallable: fixture.callable } }));

const group = { groupId: "coach:abc", label: "Coach · Taylor James", count: 5, untilMillis: null, revision: "a".repeat(64) };
const launch = { mode: "dry-run", planHash: "b".repeat(64), checksLinkedStripe: true,
  accounts: 10, byKind: { club: 3, coach: 5, "legacy-premium": 1, existing: 1 },
  clubsToMarkPaid: 1, completedApply: false, liveSubscriptions: 2, alreadyPlanned: 3,
  accountsUnknownCreation: 0, clubsUnknownCreation: 0 };

beforeEach(() => {
  fixture.auth.currentUser = { uid: "admin" };
  fixture.send.mockReset();
  fixture.callable.mockReset().mockReturnValue(fixture.send);
});

describe("FT-11", () => {
  it("applies only a reviewed plan hash and confirms the account and club total", async () => {
    fixture.send.mockResolvedValueOnce({ data: { ...launch, other: "private" } });
    const preview = await launchPlan("admin");
    expect(preview).not.toHaveProperty("other");
    expect(fixture.send).toHaveBeenCalledWith({});
    fixture.send.mockResolvedValueOnce({ data: { ...launch, mode: "apply", written: 11 } });
    expect(await launchPlan("admin", preview)).toEqual(preview);
    expect(fixture.send).toHaveBeenLastCalledWith({ apply: true, planHash: launch.planHash });
    expect(fixture.callable).toHaveBeenLastCalledWith("planExistingClients", { timeout: 300000 });
  });

  it("rejects an older server, partial counts, invalid hashes and inconsistent apply receipts", async () => {
    for (const bad of [{ checksLinkedStripe: undefined }, { byKind: { club: 10 } }, { accounts: 11 }, { planHash: "" }, { mode: "apply" }]) {
      fixture.send.mockResolvedValueOnce({ data: { ...launch, ...bad } });
      await expect(launchPlan("admin")).rejects.toThrow();
    }
    for (const bad of [{ planHash: "c".repeat(64) }, { written: 10 }, { byKind: { ...launch.byKind, club: 4, coach: 4 } }]) {
      fixture.send.mockResolvedValueOnce({ data: { ...launch, mode: "apply", written: 11, ...bad } });
      await expect(launchPlan("admin", launch)).rejects.toThrow();
    }
  });

  it("keeps unknown creation times and no-op previews out of apply", async () => {
    for (const bad of [{ accountsUnknownCreation: 1 }, { clubsUnknownCreation: 1 }, { accounts: 0, clubsToMarkPaid: 0 }]) {
      await expect(launchPlan("admin", { ...launch, ...bad })).rejects.toThrow();
    }
    expect(fixture.send).not.toHaveBeenCalled();
  });

  it("submits the reviewed group and revision, preserving the FT-11 no-end value", async () => {
    fixture.send.mockResolvedValueOnce({ data: { groups: [group] } });
    const [row] = await loadGroupPlans("admin");
    for (const untilMillis of [undefined, Date.now() + 86400000, 0]) {
      fixture.send.mockResolvedValueOnce({ data: { updated: 5, clubUpdated: false } });
      await saveGroupPlan("admin", row, untilMillis);
      expect(fixture.send).toHaveBeenLastCalledWith({ groupId: row.groupId, expectedCount: 5,
        revision: row.revision, untilMillis: untilMillis ?? NO_END_MILLIS });
    }
  });

  it("refuses duplicate or unknown groups, expired dates and incomplete group updates", async () => {
    for (const groups of [[group, group], [{ ...group, groupId: "unexpected" }], [{ ...group, revision: null }]]) {
      fixture.send.mockResolvedValueOnce({ data: { groups } });
      await expect(loadGroupPlans("admin")).rejects.toThrow();
    }
    await expect(saveGroupPlan("admin", group, Date.now() - 1)).rejects.toThrow();
    expect(fixture.send).toHaveBeenCalledTimes(3);
    fixture.send.mockResolvedValue({ data: { updated: 5, clubUpdated: false } });
    await expect(saveGroupPlan("admin", { ...group, count: 6 })).rejects.toThrow();
    await expect(saveGroupPlan("admin", { ...group, groupId: "club:abc" })).resolves.toBeUndefined();
    fixture.send.mockResolvedValue({ data: { updated: 5, clubUpdated: true } });
    await expect(saveGroupPlan("admin", { ...group, groupId: "club:abc" })).resolves.toBeUndefined();
    await expect(saveGroupPlan("admin", group)).rejects.toThrow();
  });

  it("discards a previous administrator’s preview and hides provider details", async () => {
    fixture.send.mockImplementation(() => {
      fixture.auth.currentUser = { uid: "other" };
      return { data: launch };
    });
    await expect(launchPlan("admin")).rejects.toThrow();
    await expect(launchPlan("admin", launch)).rejects.toThrow();
    await expect(saveGroupPlan("admin", group)).rejects.toThrow();
    expect(fixture.send).toHaveBeenCalledTimes(1);
    for (const reason of ["stripe-billing", "stripe-customer-missing", "stripe-unavailable"]) {
      const error = existingClientError({ code: "functions/failed-precondition", details: { reason, uid: "private" } }, true);
      expect(error).toContain("Stripe");
      expect(error).not.toContain("private");
    }
  });
});
