import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createDecipheriv } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { selectSchedule } from "../app/scripts/coach-report-schedule.mjs";

const weekStart = "2026-12-07";
const asOf = "2026-12-09";
const timezone = "America/Los_Angeles";
const roster = ["Avery", "Blake", "Casey"].map(name => ({ name, followUp: false }));
const event = { kind: "training", title: "Team training", date: weekStart, startTime: "16:10", endTime: null };
const session = { weekStart, title: "Passing practice", status: "carried", date: asOf, assignedDate: weekStart, minutes: 15 };
const player = { playerName: "Casey", sessions: [session] };
const week = { weekStart, events: [event], players: [player] };
const snapshot = { asOf, timezone, weeks: [week] };

test("private projection refuses data outside the team's prepared roster or the selected week", () => {
  for (const players of [[{ ...player, playerName: "Other team athlete" }], [player, player], [{ ...player, sessions: null }]]) {
    assert.throws(() => selectSchedule({ ...snapshot, weeks: [{ ...week, players }] }, roster), /roster/);
  }
  assert.throws(() => selectSchedule(snapshot, [...roster, { name: "Casey" }]), /roster/);
  assert.throws(() => selectSchedule({ ...snapshot, weeks: [week, week] }, roster), /Monday/);
  assert.throws(() => selectSchedule({ ...snapshot, weeks: [{ ...week, weekStart: "2026-12-08" }] }, roster), /Monday/);
  assert.throws(() => selectSchedule({ ...snapshot, timezone: "Unknown/Clock" }, roster), RangeError);
  for (const patch of [{ status: "internal" }, { date: "2026-12-14" }, { date: "2026-11-31" },
    { weekStart: "2026-12-14" }, { date: null }, { assignedDate: asOf }, { minutes: 0 }]) {
    const players = [{ ...player, sessions: [{ ...session, ...patch }] }];
    assert.throws(() => selectSchedule({ ...snapshot, weeks: [{ ...week, players }] }, roster), /session/);
  }
  for (const patch of [{ date: "2026-12-06" }, { kind: "control" }, { startTime: "25:00" }, { endTime: "15:00" }]) {
    const events = [{ ...event, ...patch }];
    assert.throws(() => selectSchedule({ ...snapshot, weeks: [{ ...week, events }] }, roster), /team event/);
  }
});

test("hosted and offline readers receive the same encrypted, roster-aligned schedule with display fields only", async t => {
  const dir = await mkdtemp(join(tmpdir(), "coach-week-package-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const internal = "synthetic-internal-identifier";
  const homework = { weekStart, date: null, title: "Ball control", minutes: null, status: "unconfirmed" };
  const schedule = { ...snapshot, programKey: internal, weeks: [{ ...week, operatorId: internal,
    events: [{ ...event, load: internal, phase: internal }],
    players: [{ ...player, playerId: internal, sessions: [{ ...session, id: internal, program: { assignmentId: internal } },
      { ...homework, receipt: internal }] }, { playerName: "Avery", sessions: [] }],
  }] };
  const teams = [{ team: "Gold", athletes: roster, club: "Synthetic", asOf, schedule },
    { team: "Blue", athletes: [], club: "Synthetic", asOf }];
  const input = join(dir, "prepared.json");
  await writeFile(input, JSON.stringify({ teams, layout: "roster-results" }));
  await promisify(execFile)(process.execPath, ["scripts/build-coach-share.mjs", input], {
    cwd: fileURLToPath(new URL("../app/", import.meta.url)),
    env: { ...process.env, TMPDIR: dir, TMP: dir, TEMP: dir, VITE_COACH_NOTES: "local", POSETEK_STAFF_HANDSET_ROSTER: "0" },
  });
  const [output] = (await readdir(dir)).filter(name => name.startsWith("coach-share-"));
  const key = await readFile(join(dir, output, "fragment.key"), "utf8");
  const bytes = await readFile(join(dir, output, "publish/view.bin"));
  const html = await readFile(join(dir, output, "offline.html"), "utf8");
  const embedded = JSON.parse(html.match(/<script type="application\/json" id="offline-report">([^<]+)<\/script>/)[1]);
  assert.equal(embedded.key, key);
  assert.deepEqual(Buffer.from(embedded.snapshot, "base64"), bytes);
  assert.ok(html.includes("connect-src 'none'"));
  const cipher = createDecipheriv("aes-256-gcm", Buffer.from(key, "base64url"), bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(-16));
  const plainText = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString("utf8");
  assert.ok(!plainText.includes(internal));
  const saved = JSON.parse(plainText);
  assert.deepEqual(saved.teams[0].schedule, { asOf, timezone, weeks: [{ weekStart, events: [event],
    players: [{ playerName: "Avery", sessions: [] }, null, { playerName: "Casey",
      sessions: [{ ...session, id: "session-1" }, { ...homework, id: "session-2" }] }],
  }] });
  assert.equal(Object.hasOwn(saved.teams[1], "schedule"), false);
});
