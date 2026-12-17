import { EngagementClock } from "../insight-usage/clock";
import type { browserEngagementEnvironment } from "../insight-usage/browser";

type Environment = ReturnType<typeof browserEngagementEnvironment>;
export interface CoachInterval { startedAtMs: number; endedAtMs: number }

export function startCoachPageSession(uid: string, env: Environment, write: (row: CoachInterval) => Promise<unknown>) {
  const clock = new EngagementClock(env.mono(), env.wall());
  let engaged = env.visible(), closed = false, disabled = false, sending = false;
  let pending: CoachInterval[] = [];
  let ready: CoachInterval[] = [];
  // Only recent intervals are accepted. Keep retries in memory, bound to this account.
  const recent = (row: CoachInterval) => row.startedAtMs >= env.wall() - 300000 && row.endedAtMs - row.startedAtMs >= 1000;
  const sameUser = () => env.currentUid() === uid;
  clock.configure(engaged, "overview");

  function sample() {
    for (const row of clock.sample(env.mono(), env.wall())) {
      if (!sameUser() || disabled) break;
      const last = pending.at(-1);
      // Date.now() and the monotonic clock can differ by a rounding millisecond.
      if (last && Math.abs(row.startedAtMillis - last.endedAtMs) <= 2 && row.endedAtMillis - last.startedAtMs <= 60000) {
        last.endedAtMs = row.endedAtMillis;
      } else {
        pending.push({ startedAtMs: row.startedAtMillis, endedAtMs: row.endedAtMillis });
      }
    }
    if (!env.visible()) engaged = false;
    clock.configure(engaged && env.visible() && sameUser() && !disabled, "overview");
  }

  async function flush() {
    if (!sameUser() || disabled) { pending = []; ready = []; return; }
    if (pending.length) {
      ready.push(...pending);
      pending = [];
    }
    ready = ready.filter(recent);
    if (sending || !env.online()) return;
    sending = true;
    try {
      while (ready.length && sameUser()) {
        const row = ready.shift()!;
        try {
          await write(row);
        } catch (error) {
          if (recent(row) && sameUser()) ready.unshift(row);
          throw error;
        }
      }
    } catch (error) {
      const code = String((error as { code?: string })?.code || "").split("/").pop();
      if (["permission-denied", "unauthenticated", "failed-precondition", "not-found", "unimplemented"].includes(code || "")) {
        disabled = true;
        ready = [];
        pending = [];
      }
      // A transient failure keeps identical bounds for retry on the next flush.
    } finally { sending = false; }
  }

  const stops = ["pointerdown", "keydown", "touchstart", "scroll"].map(name => env.on(name, event => {
    if (!event.isTrusted || !env.visible() || !sameUser() || disabled) return;
    sample();
    engaged = true;
    clock.interact(env.mono());
    clock.configure(true, "overview");
  }));
  for (const name of ["visibilitychange", "blur", "focus", "pagehide"]) {
    stops.push(env.on(name, () => {
      sample();
      if (name === "blur" || name === "pagehide" || !env.visible()) {
        engaged = false;
        clock.configure(false, "overview");
        void flush();
      }
    }));
  }
  stops.push(env.every(1000, sample), env.every(45000, () => { sample(); void flush(); }), env.on("online", () => void flush()));
  return () => {
    if (closed) return;
    closed = true;
    stops.forEach(stop => stop());
    sample();
    void flush();
  };
}
