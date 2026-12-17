import { describe, expect, it, vi } from "vitest";
import { startCoachPageSession, type CoachInterval } from "./session";
import type { browserEngagementEnvironment } from "../insight-usage/browser";

function fixture() {
  let ms = 0, visible = true, uid = "coach";
  const events = new Map<string, (event: { isTrusted: boolean }) => void>();
  const timers = new Map<number, () => void>();
  const env: ReturnType<typeof browserEngagementEnvironment> = {
    mono: () => ms, wall: () => ms, visible: () => visible, currentUid: () => uid,
    online: () => true, progressingVideo: () => false,
    on(name, cb) { events.set(name, cb); return () => events.delete(name); },
    every(interval, cb) { timers.set(interval, cb); return () => timers.delete(interval); },
  };
  const write = vi.fn<(row: CoachInterval) => Promise<void>>().mockResolvedValue(undefined);
  const stop = startCoachPageSession(uid, env, write);
  async function advance(seconds: number) {
    for (let sec = 0; sec < seconds; sec++) {
      ms += 1000;
      timers.get(1000)?.();
      if (ms % 45000 === 0) timers.get(45000)?.();
      await Promise.resolve();
    }
  }
  return { stop, write, advance, events, setUid: (id: string) => { uid = id; },
    setVisible: (value: boolean) => { visible = value; events.get("visibilitychange")?.({ isTrusted: true }); },
    total: () => write.mock.calls.reduce((sum, [row]) => sum + row.endedAtMs - row.startedAtMs, 0) };
}

describe("signed-in coach page time", () => {
  it("counts focused time, caps idle reading, and resumes on trusted interaction", async () => {
    const f = fixture();
    await f.advance(180);
    expect(f.total()).toBe(120000);
    f.events.get("scroll")?.({ isTrusted: false });
    await f.advance(45);
    expect(f.total()).toBe(120000);
    f.events.get("keydown")?.({ isTrusted: true });
    await f.advance(6);
    f.setVisible(false);
    await f.advance(80);
    f.setVisible(true);
    await f.advance(12);
    f.stop();
    expect(f.total()).toBe(126000);
    expect(f.events.size).toBe(0);
  });
  it("does not send the previous coach's remaining time under the next account", async () => {
    const f = fixture();
    await f.advance(20);
    f.setUid("next");
    f.stop();
    expect(f.write).not.toHaveBeenCalled();
  });
  it("retries the same interval after a temporary delivery failure", async () => {
    const f = fixture();
    f.write.mockRejectedValueOnce({ code: "functions/unavailable" });
    await f.advance(90);
    expect(f.write.mock.calls.map(([row]) => row)).toEqual([
      { startedAtMs: 0, endedAtMs: 45000 }, { startedAtMs: 0, endedAtMs: 45000 }, { startedAtMs: 45000, endedAtMs: 90000 },
    ]);
    f.stop();
  });
});
