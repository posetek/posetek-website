import type { FirebaseApp } from 'firebase/app';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { collection, doc, getFirestore, limit, onSnapshot, orderBy, query, where, type DocumentData } from 'firebase/firestore';
import { addDays, daysBetween, localDayString, weekOf } from '../../../../lib/contracts/planV3';
import { ownsPlayer } from '../../../../lib/identity';
import { activeProgram, mondayOf, playerSchedule, scheduleDate } from '../../../coach-view/share/scheduleModel';

export type TrainingKind = 'team' | 'personal';

// Match the iPhone's half-open plan window. Its displayed week number alone
// would clamp a future or expired plan into week one or the final week.
export function personalPlanReady(plan: DocumentData | undefined, playerId: string, now: Date) {
  if (!plan || plan.playerId !== playerId || plan.status !== 'active' || plan.requiresTrainingStartAuthorization ||
      ![1, 2, 3].includes(plan.schemaVersion ?? 1) || !Array.isArray(plan.weeks) ||
      typeof plan.startDate !== 'string' || !mondayOf(plan.startDate) || !Number.isInteger(plan.horizonWeeks)) return false;
  const today = plan.schemaVersion === 3 ? scheduleDate(now, plan.timezone ?? 'UTC') : localDayString(now, null);
  const days = daysBetween(plan.startDate, today);
  if (days === null || days < 0 || days >= plan.horizonWeeks * 7) return false;
  const week = weekOf(plan, 1 + Math.floor(days / 7));
  if (plan.schemaVersion !== 3) {
    return Array.isArray(week?.drills) && week.drills.some(drill => typeof drill?.drillId === 'string' && drill.drillId);
  }
  return Array.isArray(week?.workouts) && week.workouts.some(workout =>
    workout?.workoutId && !workout.containsValidationPendingDrills && Array.isArray(workout.blocks) &&
    workout.blocks.length > 0 && workout.blocks.every(block => block?.drillId && block.trainingPolicyVersion !== 'whole-body-v1'));
}

type Show = (kind: TrainingKind | null) => void;

// Team programs own the training screen, even when the player also has
// a personal plan. Only listen to the source the player can actually open.
export function watchTraining(playerId: string, show: Show, app?: FirebaseApp) {
  const auth = getAuth(app), actor = auth.currentUser;
  if (!actor || actor.isAnonymous || !/^[A-Za-z0-9_-]{1,128}$/.test(playerId)) return;
  const player = doc(getFirestore(auth.app), 'players', playerId);
  const options = { includeMetadataChanges: true };
  let stopTraining: (() => void) | undefined;
  let revision = 0;
  function clear() {
    ++revision;
    stopTraining?.();
    stopTraining = undefined;
    show(null);
  }
  const stopPlayer = onSnapshot(player, options, snapshot => {
    clear();
    const data = snapshot.data();
    if (actor !== auth.currentUser || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites ||
        !data || !ownsPlayer({ id: snapshot.id, exists: snapshot.exists(), data: () => data }, actor.uid)) return;

    const now = new Date(), marker = data.teamProgram;
    const program = activeProgram(marker, now);
    if (program.status === 'unavailable') return;
    if (program.status === 'active' && (!marker.programKey || typeof marker.programName !== 'string' ||
        !Number.isInteger(marker.lengthWeeks) || marker.lengthWeeks < 1 || marker.lengthWeeks > 26 ||
        mondayOf(marker.startsOn) !== marker.startsOn || addDays(marker.startsOn, marker.lengthWeeks * 7) !== marker.endsOn)) return;
    const week = program.status === 'active' ? mondayOf(scheduleDate(now, program.timezone)) : '';
    const target = program.status === 'active'
      ? query(collection(player, 'plannedWorkouts'), where('planId', '==', 'standalone'),
        where('program.programId', '==', program.programId), where('program.weekStart', '==', week))
      : query(collection(player, 'trainingPlans'), where('status', '==', 'active'), orderBy('generatedAt', 'desc'), limit(1));
    const version = revision;
    const stop = onSnapshot(target, options, result => {
      if (version !== revision || actor !== auth.currentUser) return;
      if (result.metadata.fromCache || result.metadata.hasPendingWrites) return show(null);
      try {
        const at = new Date();
        if (program.status === 'active') {
          const workouts = result.docs.map(row => ({ id: row.id, data: row.data() }));
          const schedule = playerSchedule(marker, workouts, null, week, at);
          show(schedule.status === 'active' && schedule.sessions.length > 0 ? 'team' : null);
        } else {
          show(personalPlanReady(result.docs[0]?.data(), playerId, at) ? 'personal' : null);
        }
      } catch { show(null); }
    }, () => { if (version === revision) show(null); });
    stopTraining = stop;
  }, clear);
  const stopAuth = onAuthStateChanged(auth, user => { if (user !== actor) clear(); });
  return () => { ++revision; stopPlayer(); stopTraining?.(); stopAuth(); };
}
