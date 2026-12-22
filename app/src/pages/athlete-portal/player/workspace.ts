import { DRILLS } from '../lib/drills';
import type { PortalContext } from '../views/shared';
import type { Row } from './execution';
import type { PersonalWorkoutStore } from './use-personal-workouts';
import { PLAYER_SUBROUTE_KEYS, canonicalPlayerView } from './PlayerShell';
import type { PlayerView } from './PlayerShell';
import type { ReportState } from './report';
import type { JourneyPage } from '../../../lib/player-journey/recording';

/**
 * A page pushed inside a tab, mirroring the app's `TrainingHubDestination`. The workout hub is the
 * Workouts root itself: `plan` is My workout plan (also opened from Stats), `saved` and `history`
 * are the two lists, `tests` is the six measured tests, and `test` is one test's results.
 * `report` opens the drill details from the iOS benchmark card.
 */
export type PlayerScreen = 'plan' | 'saved' | 'history' | 'tests' | 'test' | 'report' | null;

export type PlayerRoute = {
  view: PlayerView;
  screen: PlayerScreen;
  drill: string;
  session: string | null;
  rep: string | null;
  /** Return to the score cards that opened All attempts, even after a reload. */
  from?: 'stats' | 'report';
};

const WORKOUT_SCREENS = ['plan', 'saved', 'history', 'tests'];

/**
 * One parser for every link into the workspace. Links saved before the four tabs still open the
 * destination that replaced them: `view=training` (report and notification links) opens the
 * workout hub, as the app's report link does; `drill=`/`view=drills` open that test's results
 * inside Workouts; `view=profile` opens Stats; leaderboard and feed links open Home. The hub is
 * the Workouts root, so the retired `screen=workout` and `page=activities` open it too.
 */
export function playerRoute(search: string): PlayerRoute {
  const params = new URLSearchParams(search), raw = params.get('view'), requested = params.get('screen');
  const test = params.has('drill') || raw === 'drills';
  const view = test ? 'workouts' : canonicalPlayerView(raw);
  let screen: PlayerScreen = null;
  if (view === 'workouts') {
    if (test) screen = 'test';
    else if (raw !== 'training' && requested && WORKOUT_SCREENS.includes(requested)) screen = requested as PlayerScreen;
  } else if (view === 'stats' && requested === 'plan') screen = 'plan';
  else if (raw === 'stats' && requested === 'report') screen = 'report';
  const drill = params.get('drill'), from = params.get('from');
  return {
    view, screen,
    drill: DRILLS.some(item => item.key === drill) ? drill! : 'shooting',
    session: params.get('session'), rep: params.get('rep'),
    from: screen === 'test' && (from === 'stats' || from === 'report') ? from : undefined,
  };
}

export type PlayerDestination = {
  screen?: Exclude<PlayerScreen, 'test'>;
  drill?: string;
  session?: string;
  rep?: string;
  /** Set on a test opened from a Stats score card, and kept while moving inside that test. */
  from?: PlayerRoute['from'];
  /** Replace the current history entry, for a correction that Back should not return to. */
  replace?: boolean;
};

export function shownJourneyPage(route: PlayerRoute, accountSettings: boolean, guided: boolean): JourneyPage {
  if (accountSettings) return 'settings';
  if (route.screen === 'report') return 'results';
  if (route.screen === 'test') return route.session && route.rep ? 'video' : 'results';
  if (guided && (route.view === 'workouts' || route.screen === 'plan')) return 'training';
  switch (route.screen) {
    case 'plan': return 'plan';
    case 'saved': return 'saved_workouts';
    case 'history': return 'workout_history';
    case 'tests': return 'tests';
    default: return route.view;
  }
}

/** The canonical query for a destination. Unrelated parameters (preview, player) are kept. */
export function playerSearch(search: string, view: PlayerView, to: PlayerDestination = {}) {
  const params = new URLSearchParams(search);
  for (const key of PLAYER_SUBROUTE_KEYS) params.delete(key);
  params.set('view', view);
  if (to.drill) {
    params.set('drill', to.drill);
    if (to.session) params.set('session', to.session);
    if (to.rep) params.set('rep', to.rep);
    if (to.from) params.set('from', to.from);
  } else if (to.screen) params.set('screen', to.screen);
  return params.toString();
}

export type PlayerGo = (view: PlayerView, to?: PlayerDestination) => void;

/** What every tab receives. A tab owns the pages pushed inside it and renders its own header. */
export type PlayerTabProps = {
  ctx: PortalContext;
  route: PlayerRoute;
  go: PlayerGo;
  /** Browser Back, falling back to the tab root when the page was opened directly from a link. */
  back: () => void;
  /** True while this tab is the one on screen. Hidden tabs stay mounted to keep their state. */
  active: boolean;
  preview: boolean;
  athlete: Row;
  reps: Record<string, Row[]>;
  personal: PersonalWorkoutStore;
  /** The testing report, loaded once for the workspace. Home shows its focus line; Stats renders it. */
  report: ReportState;
};
