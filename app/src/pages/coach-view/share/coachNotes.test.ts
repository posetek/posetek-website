import { afterEach, expect, it, vi } from "vitest";
import type { CoachNote } from "./coachNotes";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

it("round-trips legacy and named focuses and rejects a retry that changes only the focus", async () => {
  const entries: Record<string, string> = {};
  vi.stubGlobal("localStorage", Object.assign(entries, {
    getItem: (key: string) => entries[key] ?? null,
    setItem: (key: string, value: string) => { entries[key] = value; },
  }));
  vi.stubEnv("VITE_COACH_NOTES", "local");
  const { createCoachNotes } = await import("./coachNotes");
  const client = await createCoachNotes("A".repeat(43));
  const legacy: CoachNote = { id: crypto.randomUUID(), player: 0, category: "Speed", detail: "My coaching note.", createdAt: "2026-11-23T10:00:00Z" };
  const suggested = { ...legacy, id: crypto.randomUUID(), focus: "First-step speed", createdAt: "2026-11-24T10:00:00Z" };
  await client.save(0, legacy);
  await client.save(0, suggested);
  await client.save(0, { ...suggested });
  await expect(client.list(0)).resolves.toEqual([suggested, legacy]);
  await expect(client.save(0, { ...suggested, focus: "Speed out of a turn" })).rejects.toThrow("different note");
  await expect(client.save(0, { ...legacy, focus: suggested.focus })).rejects.toThrow("different note");
  for (const focus of ["", " ", " Speed", "x".repeat(101)]) {
    await expect(client.save(0, { ...suggested, id: crypto.randomUUID(), focus })).rejects.toThrow();
  }
});
