import { useState } from "react";
import { CompactFollowUp } from "../coach-view/share/CompactFollowUp";
import type { SharedTeam } from "../coach-view/share/reportData";
import { coachSessionDate, getTeamActivity, sampleTeams } from "./coach-samples";

// The same readout as CoachFollowUpLive, using only the public sample roster.
// Additional test participants have an explicit fictional completion count.
// Workout timer totals never imply that a session was completed.
const extraWorkouts: Record<string, number> = { "Jules Clark": 1 };

export function TeamActivity() {
  const [team, setTeam] = useState(sampleTeams[0]);
  const activity = getTeamActivity(team);
  const roster: SharedTeam = {
    team: team.name, club: "Club", asOf: coachSessionDate,
    athletes: [...team.players, ...team.otherDribbleResults].map(member => {
      const workouts = "completedSessions" in member ? member.completedSessions : extraWorkouts[member.name] ?? 0;
      return {
        name: member.name, workouts, testingAttempts: 6, followUp: true,
        activity: {
          signedIn: member.signedIn, firstWorkoutCompleted: workouts > 0,
          timerRecords: member.workoutMinutes ? 1 : 0, timerMinutes: member.workoutMinutes,
        },
      };
    }),
  };
  const completed = roster.athletes.reduce((sum, row) => sum + row.workouts, 0);
  const checkIn = roster.athletes.filter(row => !row.workouts).map(row => row.name);
  return <div className="club-roster" id="workout-time">
    <div className="club-team-picker" role="group" aria-label="Choose a team">
      <span>Select team</span>
      {sampleTeams.map(item => <button type="button" key={item.id} aria-pressed={team === item}
        onClick={() => setTeam(item)}>{item.name}</button>)}
    </div>
    <h3>Athlete follow-up</h3>
    <dl>
      <div><dt>Signed in</dt><dd>{activity.signedIn}/{activity.rosterSize}</dd></div>
      <div><dt>Workouts</dt><dd>{completed}</dd></div>
      <div><dt>Workout time</dt><dd>{activity.workoutMinutes} min</dd></div>
    </dl>
    <CompactFollowUp team={roster} showCompletions messagingEnabled={false} />
    <p aria-live="polite"><strong>Check in with {checkIn.join(" and ")}.</strong> No completed workouts yet.</p>
  </div>;
}
