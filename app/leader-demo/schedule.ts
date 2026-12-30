import { dateInZone, shiftDate } from "../src/pages/insights/lib/expandedQuery";
import type { LeaderSchedule, LeaderScheduleEvent, LeaderScheduleTeam } from "../src/pages/organization-leader/leaderSchedule";
import { organizationId, teams } from "./club";

const timezone = "America/Los_Angeles";
const rotation = [
  {
    focus: "First touch",
    intent: "Open your hips before the pass arrives. Take your first touch through a gate and pass back with the other foot.",
    drills: ["Inside-outside touches", "Wall pass through a gate", "Receive on the back foot"],
    game: "vs. Summit FC",
  },
  {
    focus: "Quick turns",
    intent: "Check over your shoulder before you turn. Accelerate into the space you spotted.",
    drills: ["Sole rolls", "Inside hooks around a cone", "Pull back and turn"],
    game: "at Harbor United",
  },
  {
    focus: "Close control",
    intent: "Keep the ball within a step while you weave. Look up between cones to find the next open lane.",
    drills: ["Alternating toe taps", "Figure-eight dribbling", "Slalom into open space"],
    game: "vs. Ridge City",
  },
  {
    focus: "Passing accuracy",
    intent: "Choose a small target on the wall. Count how many times you can hit it with each foot.",
    drills: ["Side-to-side touches", "Two-touch wall passes", "One-touch target passes"],
    game: null,
  },
];

type ScheduleScope = Pick<LeaderSchedule, "organizationId" | "teamId" | "weekStart">;

export function makeSchedule({ organizationId: requested, teamId, weekStart }: ScheduleScope): LeaderSchedule {
  if (requested !== organizationId) throw new Error("Unknown demo club");
  const today = dateInZone(new Date(), timezone);
  const planned = weekStart > today;
  // Anchor the rotation to each Monday so an event stays the same across both month and week views.
  const weekNumber = Math.floor((Date.parse(weekStart) - Date.parse("0001-01-01")) / (7 * 86400000));
  const calendar: LeaderScheduleTeam[] = [];
  for (const [index, team] of teams.entries()) {
    if (teamId && team.id !== teamId) continue;
    const cycle = (weekNumber + index) % rotation.length;
    const { focus, intent, drills, game } = rotation[cycle];
    const firstDay = index % 2;
    const field = "Oak Grove Park · Field " + (index + 1);
    const playerCount = planned ? null : team.players.length - cycle;
    const events: LeaderScheduleEvent[] = [firstDay, firstDay + 3].map(day => ({
      date: shiftDate(weekStart, day), kind: "practice", source: "recurring", timezone, field,
      startTime: index < 2 ? "17:00" : "18:30", endTime: index < 2 ? "18:15" : "20:00",
      label: day === firstDay ? "Practice · " + focus : "Practice · Small-sided games", playerCount: null,
    }));
    events.push({
      date: shiftDate(weekStart, firstDay + 2), kind: "thirdDay", source: planned ? "programPlan" : "assigned",
      timezone, startTime: null, endTime: null, playerCount,
      workouts: [{
        title: "Third day · " + focus, minutes: 20, intent, playerCount,
        blocks: [
          { name: drills[0], sets: 3, reps: 60, repUnit: "seconds", perSide: false },
          { name: drills[1], sets: 3, reps: 90, repUnit: "seconds", perSide: true },
          { name: drills[2], sets: 2, reps: 2, repUnit: "minutes", perSide: true },
        ],
      }],
    });
    if (game) events.push({
      date: shiftDate(weekStart, 5 + firstDay), kind: "game", source: "dated", label: game,
      field: game.startsWith("at ") ? "Harbor Sports Park · Field 2" : field,
      timezone, startTime: "10:30", endTime: "12:00", playerCount: null,
    });
    calendar.push({
      id: team.id, name: team.name, coaches: [team.coachName], rosterCount: team.players.length,
      calendarStatus: "available", trainingStatus: planned ? "planned" : "available", events,
      practiceNotes: ["This week’s focus is " + focus.toLowerCase() + ". Bring a ball and both training jerseys."],
    });
  }
  return { organizationId, teamId, weekStart, teams: calendar };
}
