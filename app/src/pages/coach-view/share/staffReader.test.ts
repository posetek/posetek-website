import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectStaffBridge, isTopLevelStaffReview } from "./staffBridge";

const verified = {
  mode: "rehearsal", reminder: "Example reminder", last4: "0123", companyNumber: null,
  deliveryStatus: "ready", canSend: true, stopped: false, replies: [],
};

describe("top-level staff review", () => {
  let fetchState: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.stubEnv("VITE_COACH_NOTES", "local");
    const tab = {} as Window;
    Object.assign(tab, { top: tab, parent: tab });
    vi.stubGlobal("window", tab);
    vi.stubGlobal("location", new URL("http://localhost:12345/report"));
    vi.stubGlobal("document", { getElementById: () => ({ hasAttribute: () => true }) });
    vi.stubGlobal("sessionStorage", { getItem: (key: string) => key === "posetek-staff-reader-session" ? "a".repeat(64) : null });
    fetchState = vi.fn().mockResolvedValue({ ok: true, json: async () => verified });
    vi.stubGlobal("fetch", fetchState);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("reads without sending and sends only an empty fixed-recipient request on explicit action", async () => {
    const bridge = connectStaffBridge()!;
    expect(fetchState).toHaveBeenCalledTimes(0);
    expect(await bridge.state()).toEqual(verified);
    expect(fetchState).toHaveBeenCalledTimes(1);
    expect(fetchState.mock.calls[0][0]).toBe("/api/coach");
    expect(fetchState.mock.calls[0][1]).toMatchObject({ method: "GET", credentials: "omit", redirect: "error", cache: "no-store" });
    expect(fetchState.mock.calls[0][1].headers.get("Authorization")).toBe("Bearer " + "a".repeat(64));
    await bridge.send();
    expect(fetchState.mock.calls[1][0]).toBe("/api/send");
    expect(fetchState.mock.calls[1][1]).toMatchObject({ method: "POST", body: "{}" });
  });
  it.each(["http://127.0.0.1:12345/report", "http://localhost:12345/other", "https://coach.example/report", "file:///report"])(
    "leaves other top-level pages disconnected on %s", url => {
      vi.stubGlobal("location", new URL(url));
      expect(connectStaffBridge()).toBeUndefined();
      expect(fetchState).not.toHaveBeenCalled();
    },
  );
  it("excludes ordinary offline, public demo and hosted reports", () => {
    vi.stubGlobal("document", { getElementById: () => null });
    expect(isTopLevelStaffReview()).toBe(false);
    vi.stubGlobal("document", { getElementById: () => ({ hasAttribute: () => true }) });
    vi.stubEnv("VITE_COACH_NOTES", "demo");
    expect(connectStaffBridge()).toBeUndefined();
  });
  it("fails closed when the per-tab reader session or projected state is unavailable", async () => {
    const bridge = connectStaffBridge()!;
    fetchState.mockResolvedValue({ ok: true, json: async () => ({ canSend: true }) });
    await expect(bridge.state()).rejects.toThrow("Staff session unavailable");
    vi.stubGlobal("sessionStorage", { getItem: () => null });
    await expect(bridge.send()).rejects.toThrow("Reopen the private staff launcher.");
    expect(fetchState).toHaveBeenCalledTimes(1);
  });
});
