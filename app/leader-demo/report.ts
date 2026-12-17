import { dateInZone, shiftDate } from "../src/pages/insights/lib/expandedQuery";
import type { ActivePlayerRow, CoachTime, LeaderQuery, LeaderReport, TeamPlayerRow } from "../src/pages/organization-leader/leaderReport";
import { organizationId, organizationName, teams } from "./club";

const workoutPriority = ["completed", "inProgress", "endedEarly", "abandoned", "none"] as const;
const teamParticipation = [0.5, 0.28, 0.16, 0.36, 0.09];
const features = ["overview", "results", "feed", "other"] as const;
const dayMillis = 86400000;

// The same player on the same date always produces the same activity, even
// when the user opens a different team, date range or chart.
function sample(seed: number) {
  const value = Math.sin(seed) * 10000;
  return value - Math.floor(value);
}

function workoutOutcome(seed: number) {
  const result = sample(seed);
  if (result < 0.78) return "completed";
  if (result < 0.88) return "endedEarly";
  if (result < 0.95) return "inProgress";
  return "abandoned";
}

function emptyDay(date: string) {
  return {
    date, activePlayers: 0, collectedPlayers: 0, activeMinutes: 0, webMinutes: 0, iosMinutes: 0,
    workoutsStarted: 0, workoutsCompleted: 0, recordedMinutes: 0,
    featureMinutes: { workout: 0, overview: 0, feed: 0, results: 0, other: 0 },
  };
}

function emptyMetrics() {
  return {
    roster: 0, activePlayers: 0, returningPlayers: 0, collectedPlayers: 0, activeMinutes: 0,
    workoutsStarted: 0, workoutsCompleted: 0, recordedMinutes: 0, estimatedMinutes: 0,
  };
}

export function makeReport(query: LeaderQuery): LeaderReport {
  if (query.organizationId !== organizationId) throw new Error("Unknown demo club");
  const now = new Date();
  const today = dateInZone(now, "America/Los_Angeles");
  const endDate = query.period === "allTime" ? today : query.endDate;
  const startDate = query.period === "allTime" ? shiftDate(today, -364) : query.startDate;
  const daily = [];
  for (let date = startDate; date <= endDate; date = shiftDate(date, 1)) daily.push(emptyDay(date));
  const firstDay = Date.parse(startDate) / dayMillis;

  const playerRows: TeamPlayerRow[] = [];
  const activePlayerRows: ActivePlayerRow[] = [];
  const ranking: CoachTime[] = [];
  const statuses = { completed: 0, inProgress: 0, endedEarly: 0, abandoned: 0, none: 0 };
  const outcomes = { completed: 0, inProgress: 0, endedEarly: 0, abandoned: 0, unknown: 0 };
  const types = ["field", "core", "fitness", "gym"].map(key => ({ key, started: 0, completed: 0 }));
  const totals = emptyMetrics();
  const teamRows = [];

  for (const [index, team] of teams.entries()) {
    if (query.teamId && query.teamId !== team.id) continue;
    const metrics = emptyMetrics();
    metrics.roster = team.players.length;
    const coachMinutes = daily.reduce((minutes, _, dayIndex) => {
      const fraction = sample(firstDay + dayIndex + index * 113);
      return minutes + Math.round(fraction * (30 - index * 5));
    }, 0);
    ranking.push({ coachUid: team.coachUid, coachName: team.coachName, activeMinutes: coachMinutes, coverage: "complete" });

    for (const [position, player] of team.players.entries()) {
      const playerSeed = index * 100 + position;
      const displayName = player.firstName + " " + player.lastName;
      const linked = position < metrics.roster - 1;
      const signIn: TeamPlayerRow["signIn"] = linked
        ? { status: "recorded", lastSignInAtMillis: Date.parse(today) - Math.round(sample(playerSeed + 1) * 14 * dayMillis) }
        : { status: "unlinked", lastSignInAtMillis: null };
      let activeDays = 0, activeMinutes = 0, workoutsStarted = 0, workoutsCompleted = 0;
      let lastActiveDate: string | null = null;
      const logs = new Set<string>();
      const probability = teamParticipation[index] * (position % 4 === 3 ? 0.4 : 1);
      if (linked) metrics.collectedPlayers++;
      for (const [dayIndex, day] of (linked ? daily : []).entries()) {
        day.collectedPlayers++;
        const seed = ((firstDay + dayIndex) * 1000 + playerSeed) * 10;
        if (sample(seed) >= probability) continue;
        lastActiveDate = day.date;
        activeDays++;
        day.activePlayers++;
        const extraMinutes = 3 + Math.floor(sample(seed + 1) * 10);
        const feature = features[position % features.length];
        day.featureMinutes[feature] += extraMinutes;
        let trainingMinutes = 0;
        if (sample(seed + 2) < 0.65) {
          const type = types[Math.floor(sample(seed + 3) * types.length)];
          const outcome = workoutOutcome(seed + 4);
          logs.add(outcome);
          outcomes[outcome]++;
          type.started++;
          workoutsStarted++;
          day.workoutsStarted++;
          const duration = 14 + Math.floor(sample(seed + 5) * 18);
          trainingMinutes = outcome === "completed" ? duration : Math.floor(duration / 3);
          day.featureMinutes.workout += trainingMinutes;
          day.recordedMinutes += trainingMinutes;
          metrics.recordedMinutes += trainingMinutes;
          metrics.estimatedMinutes += duration;
          if (outcome === "completed") {
            type.completed++;
            workoutsCompleted++;
            day.workoutsCompleted++;
          }
        }
        const minutes = trainingMinutes + extraMinutes;
        activeMinutes += minutes;
        day.activeMinutes += minutes;
        if (sample(seed + 6) < 0.32) day.webMinutes += minutes;
        else day.iosMinutes += minutes;
      }
      statuses[workoutPriority.find(key => logs.has(key)) ?? "none"]++;
      if (activeDays > 0) {
        metrics.activePlayers++;
        activePlayerRows.push({ teamId: team.id, displayName, activeMinutes, lastActiveDate });
      }
      if (activeDays >= 2) metrics.returningPlayers++;
      metrics.activeMinutes += activeMinutes;
      metrics.workoutsStarted += workoutsStarted;
      metrics.workoutsCompleted += workoutsCompleted;
      playerRows.push({ teamId: team.id, displayName, signIn, activeMinutes: linked ? activeMinutes : null,
        lastActiveDate, workoutsStarted, workoutsCompleted });
    }
    teamRows.push({ teamId: team.id, teamName: team.name, ...metrics });
    for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] += metrics[key];
  }

  const usage = {
    statuses: { returning: totals.returningPlayers, active: totals.activePlayers - totals.returningPlayers,
      inactive: totals.collectedPlayers - totals.activePlayers, notCollected: totals.roster - totals.collectedPlayers },
    webMinutes: 0, iosMinutes: 0, overlapMinutes: 0, featureMinutes: emptyDay(today).featureMinutes,
  };
  for (const day of daily) {
    usage.webMinutes += day.webMinutes;
    usage.iosMinutes += day.iosMinutes;
    for (const feature of Object.keys(usage.featureMinutes) as (keyof typeof usage.featureMinutes)[]) {
      usage.featureMinutes[feature] += day.featureMinutes[feature];
    }
  }
  return {
    organizationId, organizationName, teamId: query.teamId, period: query.period, startDate, endDate, asOfMillis: now.valueOf(),
    teams: teams.map(({ id, name }) => ({ id, name })), totals, teamRows, daily,
    ...(query.teamId && { playerRows }), ...(query.includeActivePlayers && { activePlayerRows }),
    breakdowns: { usage, workouts: { statuses, outcomes, types } }, coachActivity: { outreach: [], ranking },
  };
}
