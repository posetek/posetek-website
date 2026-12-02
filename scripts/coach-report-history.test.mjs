import assert from "node:assert/strict";
import test from "node:test";
import { execFile } from "node:child_process";
import { createDecipheriv } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import history from "../app/scripts/coach-report-history.cjs";

const assessment = { id: "camp", label: "Team testing", startDate: "2025-03-02", endDate: "2025-03-03" };
test("projection strips context extras and rejects unknown sessions or out-of-period makeup results", () => {
  const context = history.selectReportContext({ assessments: [{ ...assessment, privateId: "private" }] });
  assert.deepEqual(context.assessments, [assessment]);
  const row = { assessmentId: "camp", notes: [], metrics: [{ label: "Sprint", result: "4 s", date: "2025-03-03" }] };
  assert.equal(history.selectHistoryReportFields({ history: [row] }, context.assessments, m => m).history[0].metrics[0].date, "2025-03-03");
  for (const r of [{ ...row, assessmentId: "elsewhere" }, { ...row, metrics: [{ ...row.metrics[0], date: "2025-03-04" }] }]) {
    assert.throws(() => history.selectHistoryReportFields({ history: [r] }, context.assessments, m => m));
  }
});
test("legacy unscoped benchmarks preserve missing ages and reject invented zeroes and newly published small groups", () => {
  const point = { age: 7, mean: null, count: null, status: "unavailable" };
  function context(groups) {
    return history.selectReportContext({ organizationPathway: { through: "2025-01-06", series: [{
      test: "Sprint", ageBasis: "team-band", unit: "m/s", description: "Speed at 5 m", groups, teamMean: null, teamCount: null,
    }] } });
  }
  assert.deepEqual(context([point]).organizationPathway.series[0].groups, [point]);
  for (const group of [{ ...point, mean: 0 }, { ...point, status: "published", count: 4, mean: 4.3 }]) assert.throws(() => context([group]));
});

const seconds = {
  test: "Sprint", ageBasis: "recorded-age", unit: "s", metric: "completionTime",
  protocolKey: "sprint-10m", protocolLabel: "10 m sprint", description: "Measured gate-to-gate time.",
  groups: [1, 2, 3, 4].map((count, i) => ({ age: 12 + i, count, mean: 3 - i / 10, status: "published" })),
  teamMean: 2.9, teamCount: 2,
};
const asTested = {
  test: "Sprint", ageBasis: "team-band", unit: "s", metric: "completionTime", timingScope: "as-tested",
  description: "Recorded times across testing setups.", teamMean: null, teamCount: null,
  groups: [{ age: 16, count: 10, mean: 2.67, status: "published" }],
};
function scopedPathway(series, gender = "girls") {
  return { gender, organizationPathway: { gender, through: "2026-11-23", series } };
}

test("projects gender-scoped speeds and separate comparable course times, including measured small groups", () => {
  const otherDistance = { ...seconds, protocolKey: "sprint-20m", protocolLabel: "20 m sprint" };
  const speed = { test: "Sprint", ageBasis: seconds.ageBasis, unit: "m/s", description: "Recorded sprint speed.",
    groups: [{ age: 12, count: 1, mean: 4, status: "published" }, { age: 13, count: 0, mean: null, status: "unavailable" }],
    teamCount: 1, teamMean: 4 };
  for (const gender of ["boys", "girls"]) {
    const input = scopedPathway([speed, seconds, otherDistance], gender);
    assert.deepEqual(history.selectReportContext(input), input);
  }
});

test("keeps as-tested time separate from individual setups and never labels it a comparable team reference", () => {
  for (const gender of ["boys", "girls"]) {
    const input = scopedPathway([seconds, asTested, { ...asTested, ageBasis: "recorded-age" }], gender);
    assert.deepEqual(history.selectReportContext(input), input);
  }
  for (const overrides of [{ protocolKey: "single" }, { protocolLabel: "Single setup" }, { timingScope: "pooled" },
    { teamMean: 2.67, teamCount: 10 }, { teamCount: 0 }, { unit: "m/s" }, { test: "Broad jump" },
    { metric: undefined, unit: "m/s" }]) {
    assert.throws(() => history.selectReportContext(scopedPathway([{ ...asTested, ...overrides }])));
  }
  assert.throws(() => history.selectReportContext(scopedPathway([asTested, asTested])), /Repeated/);
  assert.throws(() => history.selectReportContext({ organizationPathway: { through: "2026-11-23", series: [asTested] } }), /completion-time/);
  assert.throws(() => history.selectReportContext(scopedPathway([{ ...seconds, timingScope: "unknown" }])), /protocol/);
});

test("rejects cross-gender publication, duplicate protocols, unsupported timers and missing or non-comparable values", () => {
  assert.throws(() => history.selectReportContext({ ...scopedPathway([seconds]), gender: "boys" }), /gender/);
  assert.throws(() => history.selectReportContext({ organizationPathway: scopedPathway([seconds]).organizationPathway }), /gender/);
  assert.throws(() => history.selectReportContext(scopedPathway([seconds, { ...seconds, protocolLabel: "Duplicate" }])), /Repeated/);
  for (const test of ["Vertical jump", "Broad jump", "Ball striking", "Unknown station"]) {
    assert.throws(() => history.selectReportContext(scopedPathway([{ ...seconds, test }])), /completion-time/);
  }
  for (const fields of [{ unit: "m/s" }, { protocolKey: "" }, { protocolKey: " untrimmed" },
    { protocolLabel: "" }, { metric: "derivedTime" }, { metric: undefined }, { teamCount: 0 }]) {
    assert.throws(() => history.selectReportContext(scopedPathway([{ ...seconds, ...fields }])));
  }
  for (const fields of [{ count: 0 }, { mean: null }, { mean: -1 }, { status: "incompatible" }, { count: 1.5 }]) {
    assert.throws(() => history.selectReportContext(scopedPathway([{ ...seconds, groups: [{ ...seconds.groups[0], ...fields }] }])));
  }
  const withheld = { age: 12, count: 2, mean: null, status: "small-group" };
  const held = scopedPathway([{ ...seconds, groups: [withheld] }]);
  assert.deepEqual(history.selectReportContext(held), held);
  for (const test of ["Left dribble", "Right dribble", "Sprint", "Change of direction"]) {
    const input = scopedPathway([{ ...seconds, test }]);
    assert.deepEqual(history.selectReportContext(input), input);
  }
});

test("allows a full club’s distinct timing setups within the bounded scoped series limit", () => {
  const protocols = Array.from({ length: 257 }, (_, i) => ({ ...seconds, protocolKey: "setup-" + i }));
  const atLimit = scopedPathway(protocols.slice(0, 256));
  assert.equal(history.selectReportContext(atLimit).organizationPathway.series.length, 256);
  assert.throws(() => history.selectReportContext(scopedPathway(protocols)), /Invalid organization pathway/);
  const legacy = { through: "2026-11-23", series: Array.from({ length: 121 }, (_, i) => ({
    test: "Test " + i, ageBasis: "team-band", unit: "m/s", description: "Speed", groups: [], teamMean: null, teamCount: null,
  })) };
  assert.throws(() => history.selectReportContext({ organizationPathway: legacy }), /Invalid organization pathway/);
});

test("preserves known two-marker stations even when no elapsed times are published", () => {
  const pathway = scopedPathway([{ test: "Left dribble", ageBasis: "team-band", unit: "m/s", description: "Speed",
    groups: [], teamMean: null, teamCount: null }, seconds]);
  for (const stations of [["Left dribble", "Sprint"], ["Sprint"]]) {
    const organizationPathway = { ...pathway.organizationPathway, twoMarkerTests: stations };
    assert.deepEqual(history.selectReportContext({ ...pathway, organizationPathway }).organizationPathway, organizationPathway);
  }
  for (const stations of [[], ["Left dribble"], ["Sprint", "Sprint"], ["Sprint", "Right dribble"], ["Ball striking"]]) {
    assert.throws(() => history.selectReportContext({ ...pathway, organizationPathway: { ...pathway.organizationPathway, twoMarkerTests: stations } }));
  }
});

test("the official offline builder seals both genders, all-setup and exact times, and small legacy window means", async t => {
  const folder = await mkdtemp(join(tmpdir(), "coach-pathway-test-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const input = join(folder, "input.json");
  const date = "2026-11-23";
  const period = { startDate: date, endDate: date, pathway: [{
    test: "Sprint", unit: "s", groups: [{ age: 14, count: 1, mean: 2.8 }], teamCount: 1, teamMean: 2.8,
  }] };
  const teams = ["girls", "boys"].map((gender, index) => ({
    team: "Test team " + index, club: "Example club", asOf: date, athletes: [],
    ...scopedPathway([seconds, asTested, { ...seconds, protocolKey: "sprint-20m", protocolLabel: "20 m sprint", teamMean: 4 + index }], gender),
    testingWindow: period,
  }));
  for (const team of teams) team.organizationPathway.twoMarkerTests = ["Sprint"];
  const run = promisify(execFile);
  const args = ["scripts/build-coach-share.mjs", input];
  const options = { cwd: fileURLToPath(new URL("../app/", import.meta.url)), env: {
    ...process.env, TMPDIR: folder, TMP: folder, TEMP: folder, VITE_COACH_NOTES: "local", POSETEK_STAFF_HANDSET_ROSTER: "0",
  } };
  await writeFile(input, JSON.stringify({ teams, layout: "roster-results" }));
  await run(process.execPath, args, options);
  const [output] = (await readdir(folder)).filter(name => name.startsWith("coach-share-"));
  const key = await readFile(join(folder, output, "fragment.key"), "utf8");
  const bytes = await readFile(join(folder, output, "publish/view.bin"));
  const decrypt = createDecipheriv("aes-256-gcm", Buffer.from(key, "base64url"), bytes.subarray(0, 12));
  decrypt.setAuthTag(bytes.subarray(-16));
  const saved = JSON.parse(Buffer.concat([decrypt.update(bytes.subarray(12, -16)), decrypt.final()]));
  assert.deepEqual(saved, { teams, layout: "roster-results" });

  teams[0].organizationPathway.series[0] = { ...seconds, test: "Ball striking" };
  await writeFile(input, JSON.stringify({ teams, layout: "roster-results" }));
  await assert.rejects(run(process.execPath, args, options), /completion-time/);
  assert.equal((await readdir(folder)).filter(name => name.startsWith("coach-share-")).length, 1);
});
