import { beforeEach, describe, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => {
  const documents = new Map<string, any>();
  const failures = new Set<string>();
  const reads: Array<{ path: string; filters: any[] }> = [];
  const writes = vi.fn((path: string, patch: any) => { documents.set(path, { ...documents.get(path), ...patch }); });
  const serverTimestamp = vi.fn(() => new Date());
  function ref(path: string): any {
    return { id: path.split("/").at(-1), path, get: async () => {
      if (failures.has(path)) throw new Error("Read failed");
      return { id: path.split("/").at(-1), exists: documents.has(path), data: () => documents.get(path), ref: ref(path) };
    }, update: async (patch: any) => writes(path, patch) };
  }
  const comparable = (value: any) => value?.path || value;
  function collection(path: string, filters: any[] = [], limit = Infinity): any {
    return { doc: (id: string) => ref(`${path}/${id}`), where: (...filter: any[]) => collection(path, [...filters, filter], limit), limit: (value: number) => collection(path, filters, value), get: async () => {
      reads.push({ path, filters });
      if (failures.has(path)) throw new Error("Read failed");
      const keys = [...documents.keys()].filter(key => key.startsWith(path + "/") && !key.slice(path.length + 1).includes("/")
        && filters.every(([field, operator, value]) => operator === "array-contains" ? documents.get(key)?.[field]?.includes(value) : operator === ">=" ? comparable(documents.get(key)?.[field]) >= comparable(value) : operator === "<=" ? comparable(documents.get(key)?.[field]) <= comparable(value) : comparable(documents.get(key)?.[field]) === comparable(value))).slice(0, limit);
      const docs = await Promise.all(keys.map(key => ref(key).get()));
      return { docs, size: docs.length, empty: !docs.length };
    } };
  }
  return { documents, failures, reads, writes, serverTimestamp, db: { collection }, context: vi.fn() };
});
vi.mock("../../../lib/firebase", () => ({ default: { firestore: { FieldPath: { documentId: () => "__name__" }, FieldValue: { serverTimestamp: fake.serverTimestamp } } }, auth: {}, db: fake.db }));
vi.mock("../../../lib/organization-data", () => ({ getClubContext: fake.context }));
import { loadClubAccountData, loadCoachAccount, loadCoachOfPlayer, loadCoachRoster, loadCoaches, loadOrganizations, loadPlayerIndex, loadTeamPlayers, playerRow, resolvePlayerAge, savePlayerProfile } from "./accounts";

const team = { id: "team", organizationId: "club", name: "Team", coachUIDs: [], playerIds: ["wrong"] };
function seedContext() {
  const context = { role: "admin", organization: { id: "club", name: "Club", schemaVersion: 2 }, organizations: [], teams: [team], staff: [{ userUID: "assigned", firstName: "Assigned", lastName: "Coach", email: "coach@example.test", role: "coach", status: "active", teamIds: ["team"] }], players: [], invitations: [] };
  fake.context.mockResolvedValue(context);
  fake.documents.set("organizations/club", { schemaVersion: 2 });
  return context;
}
beforeEach(() => { fake.documents.clear(); fake.failures.clear(); fake.reads.length = 0; fake.context.mockReset(); fake.writes.mockClear(); fake.serverTimestamp.mockClear(); });

describe('admin age read alignment', () => {
  const now = new Date('2026-10-01T12:00:00Z');
  it('keeps a stale, undated or future age visible as an observation without passing it to the editor', () => {
    for (const ageRecordedAt of [undefined, new Date('2025-01-01'), new Date('2026-10-02')]) {
      const raw = { age: 15, ageRecordedAt }, resolved = resolvePlayerAge(raw, now);
      expect(resolved).toMatchObject({ age: null, recordedAge: 15, source: 'playerDocAge', stale: true });
      expect(raw).toEqual({ age: 15, ageRecordedAt });
    }
  });
  it('uses strict DOB or a current observation and retains legacy DOB fallback', () => {
    expect(resolvePlayerAge({ birthDate: '2011-02-31' }, now).age).toBeNull();
    expect(resolvePlayerAge({ birthDate: '2011-02-31', dateOfBirth: '2010-10-01' }, now)).toMatchObject({ age: 16, source: 'legacyDateOfBirth', stale: false });
    expect(resolvePlayerAge({ age: 15, ageRecordedAt: now }, now)).toMatchObject({ age: 15, stale: false });
  });
  it('explicitly reconfirms the same stored age with server timestamps, while unrelated saves do not refresh it', async () => {
    const oldDate = new Date('2025-01-01'); fake.documents.set('players/player', { age: 15, ageRecordedAt: oldDate, position: 'GK' });
    await savePlayerProfile('player', { position: 'CM' });
    expect(fake.documents.get('players/player').ageRecordedAt).toBe(oldDate);
    expect(fake.writes.mock.calls[0][1]).not.toHaveProperty('age');
    expect(fake.writes.mock.calls[0][1]).not.toHaveProperty('ageRecordedAt');
    fake.serverTimestamp.mockClear(); await savePlayerProfile('player', { age: 15 });
    expect(fake.serverTimestamp).toHaveBeenCalledTimes(2);
    expect(Object.keys(fake.writes.mock.calls[1][1]).sort()).toEqual(['age', 'ageRecordedAt', 'updatedAt']);
    expect(resolvePlayerAge(fake.documents.get('players/player'))).toMatchObject({ age: 15, stale: false, observationStatus: 'current' });
    expect(fake.documents.get('players/player')).not.toHaveProperty('birthDate');
  });
});

describe("admin organization choices", () => {
  it("uses one bounded point-range read and returns only raw numeric schema-version-2 organizations", async () => {
    fake.documents.set("organizations/z", { name: "Zebra", schemaVersion: 2 });
    fake.documents.set("organizations/a", { name: "Alpha", schemaVersion: 2 });
    fake.documents.set("organizations/legacy", { name: "Legacy", schemaVersion: 1 });
    fake.documents.set("organizations/unversioned", { name: "Unversioned" });
    // The mocked range comparison includes this coercible value; the raw check must reject it.
    fake.documents.set("organizations/string", { name: "String version", schemaVersion: "2" });
    fake.documents.set("organizations/future", { name: "Future", schemaVersion: 3 });
    expect((await loadOrganizations({ currentOnly: true })).map(row => row.id)).toEqual(["a", "z"]);
    expect(fake.reads).toEqual([{ path: "organizations", filters: [["schemaVersion", ">=", 2], ["schemaVersion", "<=", 2]] }]);
    // Other admin tools still explicitly support legacy organization workflows.
    expect(await loadOrganizations()).toHaveLength(6);
    expect(fake.reads).toHaveLength(2);
    expect(fake.reads[1]).toEqual({ path: "organizations", filters: [] });
    expect(fake.writes).not.toHaveBeenCalled();
  });
  it("propagates a failed bounded organization read without a fallback or empty directory", async () => {
    fake.failures.add("organizations");
    await expect(loadOrganizations({ currentOnly: true })).rejects.toThrow("Read failed");
    expect(fake.reads).toHaveLength(1);
  });
});

describe("admin roster reads", () => {
  it("resumes global lookup after the last included document, independently of displayed names", async () => {
    const docs = Array.from({ length: 501 }, (_, i) => ({
      id: String(i).padStart(3, "0"), data: () => ({ firstName: i === 0 ? "Zoe" : "Alex" }),
    }));
    const query = {
      orderBy: vi.fn().mockReturnThis(), startAfter: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValueOnce({ docs }).mockResolvedValueOnce({ docs: docs.slice(500) }),
    };
    const read = vi.spyOn(fake.db, "collection").mockReturnValue(query);
    try {
      const first = await loadPlayerIndex();
      expect(read).toHaveBeenCalledWith("players");
      expect(query.orderBy).toHaveBeenCalledWith("__name__");
      expect(query.limit).toHaveBeenCalledWith(501);
      expect(query.startAfter).not.toHaveBeenCalled();
      expect(first.players).toHaveLength(500);
      expect(first.players.at(-1)?.id).toBe("000");
      expect(first).toMatchObject({ truncated: true, nextCursor: "499" });
      const second = await loadPlayerIndex(first.nextCursor);
      expect(query.startAfter).toHaveBeenCalledWith("499");
      expect(second.players.map(player => player.id)).toEqual(["500"]);
      expect(second.truncated).toBe(false);
      expect(second.nextCursor).toBeUndefined();
    } finally {
      read.mockRestore();
    }
  });
  it("does not retain invitation secrets in the roster or raw planner inputs", () => {
    const source = { firstName: "Example", signupCode: "SAMPLE-123", code: "LEGACY-123", organizationId: "club", teamId: "team", maxDrillDifficulty: 3 };
    const row = playerRow("player", source);
    expect(row.signupCode).toBeNull(); expect(row.raw).not.toHaveProperty("signupCode"); expect(row.raw).not.toHaveProperty("code");
    expect(row.raw.maxDrillDifficulty).toBe(3); expect(row.organizationId).toBe("club");
    expect(source.signupCode).toBe("SAMPLE-123");
  });
  it("loads canonical players beyond the global 500-player index, ignoring stale projected IDs", async () => {
    for (let i = 0; i < 501; i++) fake.documents.set(`players/p${i}`, { organizationId: "club", teamId: "team", firstName: `Athlete ${i}` });
    fake.documents.set("players/wrong", { organizationId: "other", teamId: "team" });
    const rows = await loadTeamPlayers(team, []);
    expect(rows).toHaveLength(501);
    expect(rows.some(row => row.id === "wrong")).toBe(false);
  });
  it("reports failed reads rather than treating failures as an empty roster", async () => {
    fake.failures.add("players");
    await expect(loadTeamPlayers(team)).rejects.toThrow("Read failed");
  });
  it("retains legacy reference-only players but excludes migrated players from stale legacy coach mirrors", async () => {
    fake.documents.set("coaches/legacy", { userUID: "legacy", members: ["migrated"] });
    fake.documents.set("players/migrated", { organizationId: "club", teamId: "team", coachUID: "legacy" });
    fake.documents.set("players/old", { coach: { path: "coaches/legacy", id: "legacy" }, firstName: "Old" });
    const [coach] = await loadCoaches();
    expect((await loadCoachRoster(coach)).map(row => row.id)).toEqual(["old"]);
  });
  it("reads canonical organizationId and keeps difficulty-source resolution unchanged", async () => {
    fake.documents.set("coaches/original", { userUID: "original", organizationId: "club", organization: { id: "old" }, maxDrillDifficulty: 3 });
    const player = playerRow("p", { organizationId: "club", teamId: "new-team", coachUID: "original" });
    const coach = await loadCoachOfPlayer(player);
    expect(coach?.id).toBe("original");
    expect(coach?.maxDrillDifficulty).toBe(3);
    expect(coach?.organizationId).toBe("club");
  });
  it("does not restore a legacy organization when the canonical field is malformed", () => {
    expect(playerRow("p", { organizationId: null, organization: { id: "legacy" } }).organizationId).toBeNull();
  });
  it("can display assigned canonical staff without a coach mirror, without offering a rating write", async () => {
    seedContext();
    fake.documents.set("players/p", { organizationId: "club", teamId: "team", firstName: "Player" });
    const account = await loadCoachAccount("assigned", "club");
    expect(account.roster.map(row => row.id)).toEqual(["p"]);
    expect(account.ratingEditable).toBe(false);
    expect(account.coach.name).toBe("Assigned Coach");
  });
  it("reports an absent membership instead of falling back to legacy roster permissions", async () => {
    seedContext();
    fake.documents.set("coaches/former", { userUID: "former", organizationId: "club", members: ["p"] });
    await expect(loadCoachAccount("former", "club")).rejects.toThrow("no staff membership");
  });
  it("does not display a roster for malformed active manager membership", async () => {
    const context = seedContext();
    fake.context.mockResolvedValue({ ...context, staff: [{ ...context.staff[0], role: "manager", teamIds: null }] });
    fake.documents.set("players/p", { organizationId: "club", teamId: "team" });
    const account = await loadCoachAccount("assigned", "club");
    expect(account.coach.organizationStatus).toBe("invalid");
    expect(account.roster).toEqual([]);
    expect(account.teams).toEqual([]);
    expect(account.ratingEditable).toBe(false);
  });
  it("reports organization roster truncation and requires admin context", async () => {
    const context = seedContext();
    for (let i = 0; i < 2001; i++) fake.documents.set(`players/p${i}`, { organizationId: "club", teamId: "team" });
    expect((await loadClubAccountData("club")).hierarchy.limits.join(" ")).toContain("2,000");
    fake.context.mockResolvedValue({ ...context, role: "coach" });
    await expect(loadClubAccountData("club")).rejects.toThrow("admin access");
  });
});
