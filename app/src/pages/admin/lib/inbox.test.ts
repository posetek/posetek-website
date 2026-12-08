import { beforeEach, describe, expect, it, vi } from "vitest";

const { call, callable } = vi.hoisted(() => ({ call: vi.fn(), callable: vi.fn() }));
vi.mock("../../../lib/firebase", () => ({ cloud: { httpsCallable: callable } }));
import { claimInboxItem, completeInboxItem, inboxRetryDelay, isInboxItem, listInbox, releaseInboxItem } from "./inbox";

const at = 1800000000000;
const coachOpen = {
  id: "schedule-" + "a".repeat(64), source: "coach", organizationId: "club", organizationName: "Sample Club",
  teamId: "team", teamName: "Varsity", senderName: "Coach A", body: "Move Friday to Saturday.",
  state: "open", claimedBy: null, claimedAt: null, createdAt: at, completedAt: null, completedBy: null,
};
const directorClaimed = {
  ...coachOpen, id: "leader-" + "b".repeat(64), source: "director", teamId: null, teamName: null, senderName: "Dana",
  state: "claimed", claimedBy: { uid: "staff-1", name: "Sam" }, claimedAt: at + 1000,
};
const done = { ...directorClaimed, state: "done", completedAt: at + 2000, completedBy: "Sam" };

describe("Inbox item validation", () => {
  it("accepts each state with its own field combination", () => {
    for (const item of [coachOpen, directorClaimed, done,
      { ...coachOpen, state: "done", completedAt: at + 5, completedBy: null },
      { ...directorClaimed, teamId: "u12", teamName: "U12 Girls" }]) {
      expect(isInboxItem(item), JSON.stringify(item)).toBe(true);
    }
  });

  it("rejects malformed items", () => {
    const bad: unknown[] = [
      null, "item", { ...coachOpen, source: "parent" },
      { ...coachOpen, id: "leader-" + "a".repeat(64) }, { ...directorClaimed, id: "schedule-" + "b".repeat(64) },
      { ...coachOpen, id: "schedule-123" }, { ...coachOpen, id: "schedule-" + "A".repeat(64) },
      { ...coachOpen, teamId: null, teamName: null }, { ...directorClaimed, teamId: "u12", teamName: null },
      { ...directorClaimed, teamId: null, teamName: "U12" },
      { ...coachOpen, organizationName: "" }, { ...coachOpen, senderName: " " }, { ...coachOpen, body: "" },
      { ...coachOpen, body: "x".repeat(1201) }, { ...coachOpen, createdAt: "today" }, { ...coachOpen, createdAt: 0 },
      { ...coachOpen, state: "pending" },
      { ...coachOpen, claimedBy: { uid: "staff-1", name: "Sam" }, claimedAt: at },
      { ...coachOpen, completedAt: at },
      { ...directorClaimed, claimedBy: null, claimedAt: null },
      { ...directorClaimed, claimedAt: null }, { ...directorClaimed, claimedBy: { uid: "", name: "Sam" } },
      { ...directorClaimed, completedBy: "Sam" },
      { ...done, completedAt: null }, { ...done, completedBy: "" }, { ...done, claimedBy: null },
    ];
    for (const item of bad) expect(isInboxItem(item), JSON.stringify(item)).toBe(false);
  });
});

describe("Inbox callables", () => {
  beforeEach(() => { call.mockReset(); callable.mockReset().mockReturnValue(call); });

  it("lists a view with its truncation flag", async () => {
    call.mockResolvedValueOnce({ data: { items: [coachOpen, directorClaimed], truncated: true } });
    await expect(listInbox("open")).resolves.toEqual({ items: [coachOpen, directorClaimed], truncated: true });
    expect(callable).toHaveBeenCalledWith("listSupportInbox");
    expect(call).toHaveBeenCalledWith({ view: "open" });
    call.mockResolvedValueOnce({ data: { items: [done], truncated: false } });
    await expect(listInbox("done")).resolves.toEqual({ items: [done], truncated: false });
    expect(call).toHaveBeenLastCalledWith({ view: "done" });
  });

  it("treats a denied, malformed or mismatched list as a failed read", async () => {
    call.mockRejectedValueOnce(Object.assign(new Error("internal"), { code: "functions/permission-denied" }));
    await expect(listInbox("open")).rejects.toThrow("Couldn’t load the Inbox. Try again.");
    for (const data of [{ items: [{ ...coachOpen, teamName: null }], truncated: false }, { items: [coachOpen] },
      { items: null, truncated: false }, { items: [done], truncated: false }, null]) {
      call.mockResolvedValueOnce({ data });
      await expect(listInbox("open")).rejects.toThrow("The Inbox couldn’t be read. Refresh to try again.");
    }
    call.mockResolvedValueOnce({ data: { items: [coachOpen], truncated: false } });
    await expect(listInbox("done")).rejects.toThrow("couldn’t be read");
  });

  it("claims, releases and completes, accepting only the confirmed item", async () => {
    const claimed = { ...coachOpen, state: "claimed", claimedBy: { uid: "me", name: "Me" }, claimedAt: at + 1 };
    const cases = [
      [claimInboxItem, "claimSupportRequest", claimed, [coachOpen, done]],
      [releaseInboxItem, "releaseSupportRequest", coachOpen, [claimed]],
      [completeInboxItem, "completeSupportRequest", { ...coachOpen, state: "done", completedAt: at + 2, completedBy: "Me" }, [coachOpen, claimed]],
    ] as const;
    for (const [action, name, item, refused] of cases) {
      call.mockResolvedValueOnce({ data: { item } });
      await expect(action(coachOpen.id)).resolves.toEqual(item);
      expect(callable).toHaveBeenLastCalledWith(name);
      expect(call).toHaveBeenLastCalledWith({ id: coachOpen.id });
      for (const wrong of [...refused, { ...item, id: "schedule-" + "c".repeat(64) }, { ...item, body: "" }]) {
        call.mockResolvedValueOnce({ data: { item: wrong } });
        await expect(action(coachOpen.id)).rejects.toThrow("Couldn’t confirm this change. Refresh to check.");
      }
    }
  });

  it("releasing a request completed meanwhile returns it unchanged", async () => {
    const completed = { ...coachOpen, state: "done", completedAt: at + 2, completedBy: "Sam" };
    call.mockResolvedValueOnce({ data: { item: completed } });
    await expect(releaseInboxItem(coachOpen.id)).resolves.toEqual(completed);
  });

  it("shows the server's refusal when someone else holds the request", async () => {
    call.mockRejectedValueOnce(Object.assign(new Error("Sam already claimed this."), { code: "functions/failed-precondition" }));
    await expect(claimInboxItem(coachOpen.id)).rejects.toThrow(/^Sam already claimed this\.$/);
    call.mockRejectedValueOnce(Object.assign(new Error("This request is already complete."), { code: "failed-precondition" }));
    await expect(claimInboxItem(coachOpen.id)).rejects.toThrow(/^This request is already complete\.$/);
    call.mockRejectedValueOnce(Object.assign(new Error("Request unavailable."), { code: "functions/not-found" }));
    await expect(completeInboxItem(coachOpen.id)).rejects.toThrow(/^Couldn’t update this\. Try again\.$/);
    call.mockRejectedValueOnce(new Error("network"));
    await expect(releaseInboxItem(coachOpen.id)).rejects.toThrow(/^Couldn’t update this\. Try again\.$/);
  });
});

describe("navigation count retries", () => {
  it("waits longer after each failed read, up to fifteen minutes", () => {
    expect([1, 2, 3, 4, 5, 50].map(inboxRetryDelay)).toEqual([120_000, 240_000, 480_000, 900_000, 900_000, 900_000]);
    expect(inboxRetryDelay(0)).toBe(120_000);
  });
});
