import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { call, callable } = vi.hoisted(() => ({ call: vi.fn(), callable: vi.fn() }));
vi.mock("../../../lib/firebase", () => ({ cloud: { httpsCallable: callable } }));
import { INBOX_SEEN_EVENT, claimInboxItem, completeInboxItem, inboxRetryDelay, inboxSeenAt, inboxTitle, isInboxItem, listInbox, markInboxSeen, newInboxCount, releaseInboxItem } from "./inbox";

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

describe("new requests", () => {
  const stored = new Map<string, string>();
  const dispatchEvent = vi.fn();
  beforeEach(() => {
    stored.clear(); dispatchEvent.mockClear();
    vi.stubGlobal("window", { dispatchEvent, localStorage: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); } } });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("counts open requests newer than the newest one already seen", () => {
    const items = [{ createdAt: at + 30 }, { createdAt: at + 20 }, { createdAt: at + 10 }];
    expect(newInboxCount(items, 0)).toBe(3);
    expect(newInboxCount(items, at + 10)).toBe(2);
    expect(newInboxCount(items, at + 30)).toBe(0);
    expect(newInboxCount([], at)).toBe(0);
  });

  it("remembers what one staff member has seen, per account, and says so once", () => {
    expect(inboxSeenAt("staff-a")).toBe(0);
    markInboxSeen("staff-a", [{ createdAt: at + 20 }, { createdAt: at + 5 }]);
    expect(inboxSeenAt("staff-a")).toBe(at + 20);
    expect(inboxSeenAt("staff-b")).toBe(0);
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    expect(dispatchEvent.mock.calls[0][0].type).toBe(INBOX_SEEN_EVENT);
    markInboxSeen("staff-a", [{ createdAt: at + 10 }]);
    markInboxSeen("staff-a", []);
    expect(inboxSeenAt("staff-a")).toBe(at + 20);
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
  });

  it("still works for this page when the browser refuses storage", () => {
    vi.stubGlobal("window", { dispatchEvent, localStorage: { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } } });
    expect(inboxSeenAt("staff-c")).toBe(0);
    markInboxSeen("staff-c", [{ createdAt: at + 7 }]);
    expect(inboxSeenAt("staff-c")).toBe(at + 7);
  });

  it("puts the new count in front of the tab title and takes it off again", () => {
    expect(inboxTitle("PoseTek", 2)).toBe("(2) PoseTek");
    expect(inboxTitle("(2) PoseTek", 5)).toBe("(5) PoseTek");
    expect(inboxTitle("(5) Admin overview | PoseTek", 0)).toBe("Admin overview | PoseTek");
    expect(inboxTitle("PoseTek (beta)", 0)).toBe("PoseTek (beta)");
  });
});
