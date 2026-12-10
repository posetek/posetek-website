import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasUnlinkedReceipt, readPlayerWeek, readRosterProfiles, readRosterWeek, readScheduleMarker, scheduleRoster, teamCalendarReader, verifyScheduleGrant } from "./scheduleReads";

const { collection, callable, context } = vi.hoisted(() => ({ collection: vi.fn(), callable: vi.fn(), context: vi.fn() }));
vi.mock("../../lib/firebase", () => ({ db: { collection } }));
vi.mock("../../lib/organization-data", () => ({ clubCall: callable, getClubContext: context }));
beforeEach(() => { collection.mockReset(); callable.mockReset(); context.mockReset(); });

describe("signed-in schedule source", () => {
  it("checks the exact team grant again while the coach's membership stays active", async () => {
    const deny = vi.fn();
    callable.mockResolvedValueOnce({ teams: [{ organizationId: "school", id: "varsity" }] })
      .mockResolvedValueOnce({ teams: [{ organizationId: "other", id: "varsity" }, { organizationId: "school", id: "jv" }] });
    await expect(verifyScheduleGrant("school", "varsity", () => true, deny)).resolves.toBe(true);
    await expect(verifyScheduleGrant("school", "varsity", () => true, deny)).rejects.toMatchObject({ code: "permission-denied" });
    expect(deny).toHaveBeenCalledOnce();
    expect(callable.mock.calls).toEqual(Array(2).fill(["getCoachReportTeams", { organizationId: "school" }]));
  });

  it("shares one buffered calendar read including pending reads and handles a new week or refresh", async () => {
    const read = teamCalendarReader("team-b", "roster-id");
    callable.mockResolvedValue({ teamId: "team-b", timezone: "America/Los_Angeles", events: [] });
    await Promise.all([read("2026-11-30", 0), read("2026-11-23", 0), read("2026-12-14", 0)]);
    expect(callable.mock.calls).toEqual([["getTeamCalendarEvents", {
      playerId: "roster-id", from: "2026-11-23", to: "2026-12-21",
    }]]);
    await read("2026-12-21", 0);
    await read("2026-12-21", 1);
    expect(callable).toHaveBeenCalledTimes(3);
  });

  it("accepts an empty calendar and never displays another team's answer", async () => {
    const read = teamCalendarReader("assigned", "one-player");
    callable.mockResolvedValueOnce({ teamId: "other", timezone: null, events: [{ title: "wrong team" }] })
      .mockResolvedValueOnce({ teamId: null, timezone: null, events: [] });
    await expect(read("2026-11-30", 0)).rejects.toMatchObject({ code: "permission-denied" });
    expect((await read("2026-11-30", 0)).events).toEqual([]);
    expect((await teamCalendarReader("empty")("2026-11-30", 0)).events).toEqual([]);
    expect(callable).toHaveBeenCalledTimes(2);
  });

  it("checks the selected roster document's current team and club on the server", async () => {
    const get = vi.fn();
    const doc = vi.fn(() => ({ get }));
    collection.mockReturnValue({ doc });
    const profile = { organizationId: "club", teamId: "first-team", teamProgram: { state: "active" } };
    get.mockResolvedValue({ data: () => profile });
    expect((await readScheduleMarker("club", "first-team", "player-doc")).marker).toEqual(profile.teamProgram);
    expect(get).toHaveBeenCalledWith({ source: "server" });
    await expect(readScheduleMarker("club", "new-team", "player-doc")).rejects.toThrow();
    await expect(readScheduleMarker("another-club", "first-team", "player-doc")).rejects.toThrow();
    get.mockResolvedValue({ data: () => ({ ...profile, programStandIn: {} }) });
    await expect(readScheduleMarker("club", "first-team", "player-doc")).rejects.toThrow();
    await expect(readScheduleMarker("club", "first-team", "tpa_stand-in")).rejects.toThrow();
    expect(doc.mock.calls.flat()).toEqual(Array(4).fill("player-doc"));
  });

  it("reads just the displayed program weeks, falling back on missing indexes without retrying denials", async () => {
    const get = vi.fn().mockRejectedValueOnce({ code: "failed-precondition" })
      .mockResolvedValueOnce({ docs: [{ id: "a", data: () => ({ title: "Week 1" }) }], size: 1 })
      .mockResolvedValueOnce({ docs: [{ id: "b", data: () => ({ title: "Week 2" }) }], size: 1 })
      .mockRejectedValueOnce({ code: "permission-denied" });
    const query = { where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get };
    collection.mockReturnValue({ doc: () => ({ collection: () => query }) });
    const weeks = ["2026-11-30", "2026-12-07"];
    const work = await readPlayerWeek("player", "program", weeks, () => true);
    expect(work.workouts.map(row => row.id)).toEqual(["a", "b"]);
    expect(work.logs).toBeNull();
    expect(query.where.mock.calls.filter(call => call[0] === "program.weekStart")).toEqual([
      ["program.weekStart", "in", weeks], ["program.weekStart", "==", weeks[0]],
      ["program.weekStart", "==", weeks[1]], ["program.weekStart", "in", weeks],
    ]);
    await expect(readPlayerWeek("player", "program", Array(7).fill(weeks[0]), () => true)).rejects.toThrow();
    expect(get).toHaveBeenCalledTimes(4);
  });

  it("reads one player's exact program week, paging deliveries, and distinguishes a refused receipt from an empty result", async () => {
    const playerCollection = vi.fn();
    const playerDoc = vi.fn(() => ({ collection: playerCollection }));
    collection.mockReturnValue({ doc: playerDoc });
    const plans = {
      where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), startAfter: vi.fn().mockReturnThis(), get: vi.fn(),
    };
    const first = Array.from({ length: 60 }, (_, index) => ({ id: String(index), data: () => ({ title: "Fixture" }) }));
    plans.get.mockResolvedValueOnce({ docs: first, size: 60 }).mockResolvedValueOnce({ docs: [], size: 0 });
    const logs = { ...plans, where: vi.fn().mockReturnThis(), get: vi.fn().mockRejectedValue({ code: "permission-denied" }) };
    playerCollection.mockImplementation(path => path === "workoutLogs" ? logs : plans);
    const work = await readPlayerWeek("player-doc", "program", "2026-11-30", () => true);
    expect(playerDoc).toHaveBeenCalledWith("player-doc");
    const predicates = [["planId", "==", "standalone"], ["program.programId", "==", "program"], ["program.weekStart", "==", "2026-11-30"]];
    expect(plans.where.mock.calls).toEqual(predicates);
    expect(logs.where.mock.calls).toEqual([...predicates.slice(0, 2), ["source", "==", "adhoc"], predicates[2]]);
    expect(plans.startAfter).toHaveBeenCalledWith(first[59]);
    expect(plans.get.mock.calls).toEqual([[{ source: "server" }], [{ source: "server" }]]);
    expect(work.workouts).toHaveLength(60);
    expect(work.logs).toBeNull();

    playerCollection.mockClear();
    plans.get.mockResolvedValueOnce({ docs: [], size: 0 });
    const receipt = { schemaVersion: 2, workoutId: "offline", program: { assignmentId: "orphan" } };
    logs.get.mockResolvedValueOnce({ docs: [{ id: "offline", data: () => receipt }], size: 1 });
    const week = await readPlayerWeek("next-player", "program", "2026-12-07", () => true);
    expect(week).toEqual({ workouts: [], logs: [{ id: "offline", data: receipt }] });
    expect(playerCollection.mock.calls).toEqual([["plannedWorkouts"], ["workoutLogs"]]);
    expect(hasUnlinkedReceipt([], week.logs!)).toBe(true);
    expect(hasUnlinkedReceipt([{ id: "delivery", data: { program: { assignmentId: "orphan" } } }], week.logs!)).toBe(false);
  });
});

describe("roster week", () => {
  const now = new Date("2026-12-02T21:00:00Z");
  const marker = { schemaVersion: 1, state: "active", programId: "december", startsOn: "2026-11-30",
    endsOn: "2026-12-28", timezone: "America/Los_Angeles" };

  const rosterContext = (ids: string[]) => ({
    role: "coach" as const, organization: { id: "school", name: "School", schemaVersion: 2 },
    organizations: [], staff: [], invitations: [],
    teams: [{ id: "jv", name: "JV", organizationId: "school", coachUIDs: [], playerIds: ids }],
    players: ids.map(id => ({ id, firstName: "Athlete " + id, lastName: "", teamId: "jv", organizationId: "school", canIssueSignupCode: false })),
  });

  it("uses the canonical club roster including untested Demo Player, excludes stand-ins and rejects other club, team and role", () => {
    const club = rosterContext(["demo", "tpa_test", "transferred", "demo"]);
    club.players[0].firstName = "Demo Player";
    club.players[2].teamId = "varsity";
    club.players.push({ ...club.players[0], id: "not-in-team" });
    expect(scheduleRoster(club, "school", "jv")).toEqual([{ id: "demo", name: "Demo Player" }]);
    expect(() => scheduleRoster(club, "other", "jv")).toThrow();
    expect(() => scheduleRoster(club, "school", "other")).toThrow();
    expect(() => scheduleRoster({ ...club, role: "manager" }, "school", "jv")).toThrow();
  });

  it("bounds parallel reads, preserves roster order and isolates unreadable players, markers and logs", async () => {
    const players = Array.from({ length: 9 }, (_, i) => ({ id: String(i), name: "Athlete " + i }));
    let active = 0, peak = 0;
    const layers = vi.fn();
    collection.mockReturnValue({ doc: (id: string) => ({
      get: async () => {
        peak = Math.max(peak, ++active);
        await new Promise(resolve => setTimeout(resolve, 1));
        active--;
        if (id === "0") throw { code: "permission-denied" };
        return { data: () => ({ organizationId: "school", teamId: id === "1" ? "another" : "jv",
          teamProgram: id === "2" ? null : marker }) };
      },
      collection: (path: string) => {
        layers(id, path);
        return { where() { return this; }, limit() { return this; }, async get() {
          if (id === "3" && path === "workoutLogs") throw { code: "permission-denied" };
          const docs = [{ id: path, data: () => ({ title: "Test" }) }];
          return { size: docs.length, docs };
        } };
      },
    }) });
    context.mockResolvedValue(rosterContext(players.map(p => p.id)));
    const profiles = await readRosterProfiles("school", "jv", () => true);
    const results = await readRosterWeek(profiles, "2026-11-30", now, () => true);
    expect(peak).toBe(4);
    expect(results.map(r => r.id)).toEqual(players.filter(p => p.id !== "1").map(p => p.id));
    expect(results[0].kind).toBe("unavailable");
    expect(results[1]).toMatchObject({ kind: "ready", marker: null, workouts: [] });
    expect(results[2]).toMatchObject({ kind: "ready", workouts: [{ id: "plannedWorkouts" }], logs: null });
    expect(results[3]).toMatchObject({ kind: "ready", logs: [{ id: "workoutLogs" }] });
    expect(layers.mock.calls.every(([id]) => Number(id) >= 3)).toBe(true);
  });

  it("drops canonical program stand-ins even when an internal row has a non-prefixed ID", async () => {
    context.mockResolvedValue(rosterContext(["abcd"]));
    collection.mockReturnValue({ doc: () => ({ get: async () => ({ data: () => ({ organizationId: "school", teamId: "jv", programStandIn: {} }) }) }) });
    expect(await readRosterProfiles("school", "jv", () => true)).toEqual([]);
  });

  it("stops launching reads and drops an in-flight team's answer when the grant or view changes", async () => {
    let current = true;
    const get = vi.fn(async () => {
      current = false;
      return { data: () => ({ organizationId: "school", teamId: "jv", teamProgram: marker }) };
    });
    const layers = vi.fn();
    collection.mockReturnValue({ doc: () => ({ get, collection: layers }) });
    const players = Array.from({ length: 10 }, (_, index) => ({ id: String(index), name: "Example" }));
    context.mockResolvedValue(rosterContext(players.map(p => p.id)));
    expect(await readRosterProfiles("school", "jv", () => current)).toEqual([]);
    expect(get).toHaveBeenCalledTimes(1);
    expect(layers).not.toHaveBeenCalled();
  });
});
