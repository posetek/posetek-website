import { db } from '../../../lib/firebase';
import type { Row } from './execution';
import { allWorkoutLogs } from './workouts/use-workout-logs';

export type Training = { plans: Row[]; logs: Row[]; sessions: Row[]; published: Row[] };

// Only published workouts and recorded activity. Never subscribe to the
// player's proposals, personal conversations or in-progress workout editor.
export async function loadCoachTraining(playerId: string): Promise<Training> {
  const player = db.collection('players').doc(playerId);
  async function rows(collection: string): Promise<Row[]> {
    const result = await player.collection(collection).get({ source: 'server' });
    return result.docs.map(doc => ({ ...doc.data(), id: doc.id }));
  }
  const [plans, logs, sessions, published, personalLogs] = await Promise.all([
    rows('trainingPlans'), rows('workoutLogs'), rows('trainingSessions'), rows('personalWorkouts'), rows('personalWorkoutLogs'),
  ]);
  return {
    plans: plans.sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active')),
    logs: allWorkoutLogs(logs, [], Object.fromEntries(personalLogs.map(log => [log.id, log]))),
    sessions, published,
  };
}
