import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { previewData } from '../lib/preview';
import { previewHistory } from './workouts/hub';
import CoachReview, { CoachTrainingSummary } from './CoachReview';
import { loadCoachTraining } from './coach-training';

const reads = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/firebase', () => ({
  default: {}, auth: { currentUser: { uid: 'viewer' } }, cloud: {}, storage: {},
  db: { collection: (root: string) => ({ doc: (id: string) => ({
    collection: (collection: string) => ({ get: (options: unknown) => reads(root, id, collection, options) }),
  }) }) },
}));

function review(query: string) {
  const data = previewData();
  const ctx = {
    ...data, access: 'coach' as const, athlete: { ...data.athlete, organizationId: 'club', teamId: 'blue' },
    notify: () => {}, allStatsReps: () => Object.values(data.reps).flat(),
  };
  return renderToStaticMarkup(<MemoryRouter initialEntries={['/athlete?workspace=player&player=preview-player&' + query]}>
    <CoachReview ctx={ctx} reps={data.reps} />
  </MemoryRouter>);
}

describe('coach player review', () => {
  it('shares player Stats and returns to the verified team, ignoring URL scope and personal routes', () => {
    for (const page of ['view=stats&from=coach&teamId=red', 'view=coach&personalConversation=private', 'view=home', 'view=stats&screen=plan']) {
      const html = review(page);
      expect(html).toContain('Jordan Rivera');
      expect(html).toContain('Coach view · Read only');
      expect(html).toContain('href="/insights?view=profiles&amp;orgId=club&amp;teamId=blue"');
      expect(html).toContain('Skill benchmarks');
      expect(html).toContain('5/5 recorded');
      expect(html).not.toMatch(/Ask the AI Coach|Start a workout|Build my|Account settings|Player tabs|private/);
    }
  });

  it('keeps the workout builder and saved drafts out of all workout links', () => {
    const html = review('view=workouts&screen=saved&personalWorkout=secret');
    expect(html).toContain('Loading workouts');
    expect(html).not.toMatch(/Build Workout|secret|Create a workout/);
    const empty = renderToStaticMarkup(<CoachTrainingSummary plans={[]} logs={[]} sessions={[]} published={[]} />);
    expect(empty).toContain('No training plan yet.');
    expect(empty).toContain('No workouts or free sessions logged yet.');
  });

  it('reads only the selected player’s published work, plans and logged activity from the server', async () => {
    reads.mockImplementation((_root, _id, collection) => ({
      docs: collection === 'personalWorkouts' ? [{ id: 'record', data: () => ({ title: 'Finishing', blocks: [{ name: 'One touch' }] }) }] : [],
    }));
    const data = await loadCoachTraining('selected');
    expect(reads.mock.calls).toEqual(['trainingPlans', 'workoutLogs', 'trainingSessions', 'personalWorkouts', 'personalWorkoutLogs']
      .map(name => ['players', 'selected', name, { source: 'server' }]));
    const html = renderToStaticMarkup(<CoachTrainingSummary {...data} logs={previewHistory()} />);
    expect(html).toContain('Finishing');
    expect(html).toContain('One touch');
    expect(html).toContain('wk-history-card');
    expect(html).not.toMatch(/Open workout|Resume workout|Start workout|Create an edited copy/);
  });
});
