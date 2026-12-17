import { describe, expect, it, vi } from "vitest";
import { FRESH_FOR_MS, ReadCache, cacheFor, isDenied, readKey } from "./scheduleCache";

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const week = readKey("club", "u12", "2026-12-07");

describe("schedule read cache", () => {
  it("shares a read in flight with a calendar mounted after the first one left, and tells only the mounted one", async () => {
    const cache = new ReadCache<string>();
    const answer = deferred<string>();
    const load = vi.fn(() => answer.promise);
    const first = vi.fn(), second = vi.fn();
    const leave = cache.subscribe(first);
    cache.need(week, load);
    leave();
    cache.subscribe(second);
    cache.need(week, load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.read(week)).toEqual({ status: "loading" });
    const before = cache.version();
    answer.resolve("December");
    await settle();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(cache.version()).not.toBe(before);
    expect(cache.read(week)).toEqual({ status: "ready", data: "December" });
  });

  it("reuses a loaded week for sixty seconds, then reads it again while still showing the old data", async () => {
    let now = 1_000;
    const cache = new ReadCache<string>(() => now);
    const refresh = deferred<string>();
    const load = vi.fn().mockResolvedValueOnce("old").mockReturnValueOnce(refresh.promise);
    cache.need(week, load);
    await settle();
    now += FRESH_FOR_MS - 1;
    cache.need(week, load);
    expect(load).toHaveBeenCalledTimes(1);
    now += 1;
    cache.need(week, load);
    cache.need(week, load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(cache.read(week)).toEqual({ status: "ready", data: "old" });
    refresh.resolve("new");
    await settle();
    expect(cache.read(week)).toEqual({ status: "ready", data: "new" });
    now += FRESH_FOR_MS - 1;
    cache.need(week, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps the old data when a refresh fails, and tries again the next time the week is needed", async () => {
    let now = 0;
    const cache = new ReadCache<string>(() => now);
    const load = vi.fn().mockResolvedValueOnce("old").mockRejectedValueOnce(Object.assign(Error("offline"), { code: "unavailable" }))
      .mockResolvedValueOnce("new");
    cache.need(week, load);
    await settle();
    now += FRESH_FOR_MS;
    cache.need(week, load);
    await settle();
    expect(cache.read(week)).toEqual({ status: "ready", data: "old" });
    cache.need(week, load);
    await settle();
    expect(load).toHaveBeenCalledTimes(3);
    expect(cache.read(week)).toEqual({ status: "ready", data: "new" });
  });

  it("shows a first failure, says whether access was refused, and loads again when needed", async () => {
    const cache = new ReadCache<string>();
    const listener = vi.fn();
    cache.subscribe(listener);
    const load = vi.fn().mockRejectedValueOnce(Object.assign(Error("no"), { code: "functions/permission-denied" }))
      .mockRejectedValueOnce(Error("offline")).mockReturnValueOnce(new Promise(() => {}));
    cache.need(week, load);
    await settle();
    expect(cache.read(week)).toEqual({ status: "error", denied: true });
    cache.need(week, load);
    expect(cache.read(week)).toEqual({ status: "loading" });
    await settle();
    expect(cache.read(week)).toEqual({ status: "error", denied: false });
    listener.mockClear();
    cache.need(week, load);
    // Going back to loading is announced at once, so a Retry is visible before the answer.
    expect(listener).toHaveBeenCalledTimes(1);
    expect(cache.read(week)).toEqual({ status: "loading" });
  });

  it("turns a loader that throws at once into a failed read", async () => {
    const cache = new ReadCache<string>();
    cache.need(week, () => { throw Object.assign(Error("gone"), { code: "unauthenticated" }); });
    await settle();
    expect(cache.read(week)).toEqual({ status: "error", denied: true });
  });

  it("never shares an entry between accounts, organizations, teams or weeks", async () => {
    const accountA = vi.fn(), accountB = vi.fn();
    expect(cacheFor(accountA)).toBe(cacheFor(accountA));
    expect(cacheFor(accountA)).not.toBe(cacheFor(accountB));
    cacheFor<string>(accountA).need(week, async () => "A");
    await settle();
    expect(cacheFor<string>(accountA).read(week)).toEqual({ status: "ready", data: "A" });
    expect(cacheFor<string>(accountB).read(week)).toEqual({ status: "loading" });
    const keys = [week, readKey("other-club", "u12", "2026-12-07"), readKey("club", "u14", "2026-12-07"), readKey("club", null, "2026-12-07"),
      readKey("club", "u12", "2026-12-14")];
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys.slice(1)) expect(cacheFor<string>(accountA).read(key)).toEqual({ status: "loading" });
  });

  it("keeps a late answer under its own week, so it cannot appear in the week now shown", async () => {
    const cache = new ReadCache<string>();
    const december = deferred<string>();
    const next = readKey("club", "u12", "2027-01-04");
    cache.need(week, () => december.promise);
    cache.need(next, () => new Promise(() => {}));
    december.resolve("December");
    await settle();
    expect(cache.read(next)).toEqual({ status: "loading" });
    expect(cache.read(week)).toEqual({ status: "ready", data: "December" });
  });

  it("recognises refused access by its code only", () => {
    expect(isDenied({ code: "functions/permission-denied" })).toBe(true);
    expect(isDenied({ code: "unauthenticated" })).toBe(true);
    expect(isDenied(Error("permission-denied"))).toBe(false);
    expect(isDenied(null)).toBe(false);
  });
});
