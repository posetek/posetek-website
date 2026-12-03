import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createCoachDemoSnapshot } from "../app/scripts/coach-demo-snapshot.mjs";

const script = fileURLToPath(new URL("../app/scripts/coach-demo-snapshot.mjs", import.meta.url));

test("the standalone demo CLI and import return the same fictional rosters", () => {
  const sample = createCoachDemoSnapshot();
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, [script], { encoding: "utf8" })), sample);
  assert.deepEqual(sample.teams.map(t => [t.club, t.team, t.athletes.length]), [
    ["Demo program", "Varsity", 24], ["Demo program", "JV", 18],
  ]);
  const athletes = sample.teams.flatMap(t => t.athletes);
  assert.deepEqual(athletes.map(a => a.name), Array.from({ length: 42 }, (_, i) =>
    "Player " + String(i + 1).padStart(2, "0")));
  assert(athletes.some(a => a.testingAttempts === 0));
  assert(athletes.some(a => a.testingAttempts > 0 && a.testingAttempts < 6));
  assert(athletes.some(a => a.report.metrics.some(m => m.estimated)));
  assert(athletes.some(a => new Set(a.report.metrics.filter(m => m.result).map(m => m.date)).size === 2));
  assert(athletes.some(a => a.activity.signedIn === null && a.activity.timerRecords === null));
  assert(athletes.some(a => a.activity.signedIn && !a.activity.firstWorkoutCompleted));
  assert(athletes.some(a => a.activity.firstWorkoutCompleted && a.activity.timerMinutes === 0));
  assert(athletes.some(a => a.activity.timerRecords > 0 && a.activity.timerMinutes > 0));
  for (const athlete of athletes) {
    assert.equal(athlete.testingAttempts, athlete.report.metrics.filter(m => m.result !== null).length);
    assert.equal(athlete.workouts > 0, athlete.activity.firstWorkoutCompleted === true);
  }
  athletes[0].name = "Edited";
  assert.equal(createCoachDemoSnapshot().teams[0].athletes[0].name, "Player 01");
});

test("each team comparison uses its displayed scores, including ties and the direction of the test", () => {
  const { teams } = createCoachDemoSnapshot();
  for (const team of teams) {
    const paths = team.testingWindow.pathway;
    assert.equal(new Set(paths.map(s => s.test)).size, 6);
    assert(paths.every(s => s.groups.length > 0));
    for (const [i, path] of paths.entries()) {
      const metrics = team.athletes.map(a => a.report.metrics[i]);
      const scores = metrics.filter(m => m.result !== null);
      const data = scores.map(m => Number.parseFloat(m.result));
      assert.equal(scores.length, path.teamCount);
      const digits = path.unit === "s" ? 2 : 1;
      const scale = 10 ** digits;
      const mean = data.reduce((sum, n) => sum + Math.round(scale * n), 0) / data.length / scale;
      assert.equal(path.teamMean, Number(mean.toFixed(2)));
      for (const metric of scores) {
        assert.equal(metric.label, path.test);
        assert(metric.result.endsWith(" " + path.unit));
        assert([team.testingWindow.startDate, team.testingWindow.endDate].includes(metric.date));
        assert.equal(metric.average, mean.toFixed(digits) + " " + path.unit);
        assert.equal(metric.count, scores.length);
        const own = Number.parseFloat(metric.result);
        const rank = 100 * data.reduce((sum, value) => {
          if (value === own) return sum + 0.5;
          const better = path.unit === "s" ? own < value : own > value;
          return sum + Number(better);
        }, 0) / data.length;
        assert.equal(metric.percentile, 5 * Math.round(rank / 5));
        assert.equal(metric.band, rank < 25 ? "practice" : rank < 75 ? "middle" : "strong");
      }
      for (const missing of metrics.filter(m => m.result === null)) assert.equal(missing.percentile, undefined);
    }
  }
});

test("age pathways pool each player once across teams and include every measured age group", () => {
  const { teams } = createCoachDemoSnapshot();
  const ageCycles = [[16, 17, 15, 16, 17, 17, 18, 16], [14, 15, 14, 16, 15, 15]];
  const athletes = teams.flatMap((t, teamIndex) => t.athletes.map((athlete, i) => ({
    athlete, age: ageCycles[teamIndex][i % ageCycles[teamIndex].length],
  })));
  for (const [i, series] of teams[0].testingWindow.pathway.entries()) {
    assert.deepEqual(series.groups, teams[1].testingWindow.pathway[i].groups);
    const expected = [];
    for (const age of [14, 15, 16, 17, 18]) {
      const scores = athletes.filter(p => p.age === age).map(p => p.athlete.report.metrics[i].result)
        .filter(value => value !== null).map(Number.parseFloat);
      if (!scores.length) continue;
      const scale = series.unit === "s" ? 100 : 10;
      const mean = scores.reduce((sum, n) => sum + Math.round(n * scale), 0) / scores.length / scale;
      expected.push({ age, count: scores.length, mean: Number(mean.toFixed(2)) });
    }
    assert.deepEqual(series.groups, expected);
  }
});

test("synthetic schedules keep team events, dated player sessions and weekly homework in their own scope", () => {
  const { teams } = createCoachDemoSnapshot();
  const ids = new Set();
  for (const team of teams) {
    const { weeks, timezone, asOf } = team.schedule;
    assert.equal(timezone, "America/Los_Angeles");
    assert.equal(asOf, "2026-04-15");
    assert.deepEqual(weeks.map(week => week.weekStart), ["2026-04-06", "2026-04-13", "2026-04-20"]);
    for (const week of weeks) {
      assert.deepEqual(week.players.map(p => p.playerName), team.athletes.map(p => p.name));
      const sunday = new Date(week.weekStart + "T00:00:00Z");
      sunday.setUTCDate(sunday.getUTCDate() + 6);
      const inWeek = date => date >= week.weekStart && date <= sunday.toISOString().slice(0, 10);
      assert(week.events.every(e => inWeek(e.date) && e.title.startsWith(team.shortName)));
      assert.deepEqual(week.events.map(e => e.kind), ["training", "game"]);
      assert.deepEqual(week.players.at(-1).sessions, []);
      for (const [i, player] of week.players.slice(0, -1).entries()) {
        assert.equal(player.sessions.length, 2);
        const [dated, homework] = player.sessions;
        assert(inWeek(dated.date));
        assert.equal(homework.date, null);
        for (const session of player.sessions) {
          assert(!ids.has(session.id));
          ids.add(session.id);
          assert.equal(session.weekStart, week.weekStart);
          assert(session.minutes === null || session.minutes > 0);
        }
        if (dated.status === "done") assert(team.athletes[i].workouts > 0);
        if (dated.status === "carried") {
          assert.equal(dated.date, asOf);
          assert(inWeek(dated.assignedDate) && dated.assignedDate < asOf);
        }
      }
      assert.notEqual(week.players[0].sessions[0].title, week.players[1].sessions[0].title);
    }
  }
  const [varsity, jv] = teams.map(t => t.schedule.weeks[1]);
  assert.notEqual(varsity.players[0].sessions[0].title, jv.players[0].sessions[0].title);
  for (const week of [varsity, jv]) {
    const sample = week.players.slice(0, 5).map(player => player.sessions[0]);
    assert.deepEqual([sample[0].status, sample[2].status, sample[4].status], ["due", "done", "unconfirmed"]);
    assert.equal(sample[0].title, sample[2].title);
    assert.equal(sample[0].title, sample[4].title);
    assert.equal(sample[0].date, sample[2].date);
    assert.equal(sample[0].date, sample[4].date);
  }
  assert(jv.events.some(e => e.startTime === null && e.endTime === null));
});
