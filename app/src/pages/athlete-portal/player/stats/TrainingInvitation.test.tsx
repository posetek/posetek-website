import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PlayerShell from '../PlayerShell';
import { TrainingInvitationView } from './TrainingInvitation';
import { personalPlanReady, watchTraining } from './training-ready';

const sdk = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'owner', isAnonymous: false } },
  observe: vi.fn(), onAuth: vi.fn(),
}));
vi.mock('firebase/auth', () => ({ getAuth: () => sdk.auth, onAuthStateChanged: sdk.onAuth }));
vi.mock('firebase/firestore', () => ({ getFirestore: () => 'db', doc: (...path: unknown[]) => path.join('/'),
  collection: (_: unknown, name: string) => name, query: (...args: unknown[]) => args,
  where: (...args: unknown[]) => args, orderBy: vi.fn(), limit: vi.fn(), onSnapshot: sdk.observe }));

const now = new Date('2026-11-04T10:00:00-08:00');
const monday = '2026-11-02';
const plan = { playerId: 'player', schemaVersion: 3, status: 'active', startDate: monday, timezone: 'America/Los_Angeles',
  horizonWeeks: 1, weeks: [{ weekNumber: 1, workouts: [{ workoutId: 'day-2', blocks: [{ drillId: 'passing' }] }] }] };
const team = { schemaVersion: 1, state: 'active', programId: 'fall', programKey: 'fall', programName: 'Fall',
  lengthWeeks: 1, timezone: plan.timezone, startsOn: monday, endsOn: '2026-11-09' };
const delivery = { planId: 'standalone', revision: 1, title: 'Control', status: 'ready', program: {
  programId: 'fall', assignmentId: 'control', deliveryRev: 1, state: 'active', weekStart: monday, delivery: 'assigned',
  assignedDate: '2026-11-06', windowStart: '2026-11-06T08:00:00Z', windowEnd: '2026-11-07T08:00:00Z',
} };
const profile = (teamProgram?: unknown, userUID = 'owner') =>
  ({ metadata: {}, id: 'player', exists: () => true, data: () => ({ userUID, teamProgram }) });
const rows = (values: unknown[], metadata = {}) =>
  ({ metadata, docs: values.map((value, i) => ({ id: String(i), data: () => value })) });

beforeEach(() => {
  vi.useFakeTimers().setSystemTime(now);
  sdk.auth.currentUser = { uid: 'owner', isAnonymous: false };
  sdk.observe.mockReset().mockReturnValue(vi.fn());
  sdk.onAuth.mockReset().mockReturnValue(vi.fn());
});
afterEach(() => { vi.useRealTimers(); });

it.each([['team', 'Follow your team program'], ['personal', 'Follow your training plan']] as const)(
  'keeps one public App Store link when a %s plan is ready', (kind, heading) => {
    const html = renderToStaticMarkup(<MemoryRouter>
      <PlayerShell activeView="stats" showTrainingLink><TrainingInvitationView kind={kind} /></PlayerShell>
    </MemoryRouter>);
    expect(html).toContain(heading);
    expect(html).toContain('same email and password');
    expect(html.match(/>Start Training<\/a>/g)).toHaveLength(1);
    expect(html).toContain('href="https://apps.apple.com/app/id6744976472"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

it('checks personal plan dates, content and player identity before inviting', () => {
  expect(personalPlanReady(plan, 'player', now)).toBe(true);
  expect(personalPlanReady(plan, 'player', new Date('2026-11-02T07:59:59Z'))).toBe(false);
  expect(personalPlanReady(plan, 'player', new Date('2026-11-09T08:00:00Z'))).toBe(false);
  for (const patch of [{ playerId: 'other' }, { status: 'completed' }, { schemaVersion: 4 }, { weeks: [] },
    { weeks: [{ weekNumber: 1, workouts: [] }] }, { timezone: 'invalid' }, { requiresTrainingStartAuthorization: true }]) {
    expect(personalPlanReady({ ...plan, ...patch }, 'player', now)).toBe(false);
  }
  const legacy = { ...plan, schemaVersion: 2, weeks: [{ weekNumber: 1, drills: [{ drillId: 'passing' }] }] };
  expect(personalPlanReady(legacy, 'player', now)).toBe(true);
});

it('uses the current team week first even on rest days and never falls back to a hidden personal plan', () => {
  const show = vi.fn(), stop = watchTraining('player', show)!;
  const player = sdk.observe.mock.calls[0][2];
  player(profile());
  const personal = sdk.observe.mock.calls[1][2];
  personal(rows([plan]));
  expect(show).toHaveBeenLastCalledWith('personal');
  player(profile(team));
  expect(show).toHaveBeenLastCalledWith(null);
  const [target, , publish] = sdk.observe.mock.calls[2];
  expect(target).toEqual(['plannedWorkouts', ['planId', '==', 'standalone'], ['program.programId', '==', 'fall'], ['program.weekStart', '==', monday]]);
  publish(rows([]));
  personal(rows([plan]));
  expect(show).toHaveBeenLastCalledWith(null);
  publish(rows([delivery]));
  expect(show).toHaveBeenLastCalledWith('team');
  publish(rows([delivery, { ...delivery, status: 'replaced', program: { ...delivery.program, deliveryRev: 2, state: 'withdrawn' } }]));
  expect(show).toHaveBeenLastCalledWith(null);
  publish(rows([{ ...delivery, status: 'list', program: { ...delivery.program, delivery: 'homework' } }]));
  expect(show).toHaveBeenLastCalledWith('team');
  player(profile({ ...team, state: 'ended' }));
  expect(sdk.observe.mock.calls[3][0][0]).toBe('trainingPlans');
  stop();
});

it('suppresses stale, pending, unreadable and unowned results and clears on sign out', () => {
  const show = vi.fn(), stop = watchTraining('player', show)!;
  const player = sdk.observe.mock.calls[0][2];
  player({ ...profile(), metadata: { fromCache: true } });
  player(profile(null, 'another'));
  player(profile({ state: 'active' }));
  expect(sdk.observe).toHaveBeenCalledTimes(1);
  player(profile());
  const [, , publish, fail] = sdk.observe.mock.calls[1];
  publish(rows([plan], { fromCache: true }));
  publish(rows([plan], { hasPendingWrites: true }));
  expect(show).not.toHaveBeenCalledWith('personal');
  publish(rows([plan]));
  expect(show).toHaveBeenLastCalledWith('personal');
  fail();
  expect(show).toHaveBeenLastCalledWith(null);
  player(profile());
  const next = sdk.observe.mock.calls[2][2];
  next(rows([plan]));
  sdk.onAuth.mock.calls[0][1](null);
  next(rows([plan]));
  expect(show).toHaveBeenLastCalledWith(null);
  stop();
});
