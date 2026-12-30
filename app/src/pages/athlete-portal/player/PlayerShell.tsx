import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { appStoreUrl } from '../../landing/player-app-store';
import { AppStoreQr } from '../../landing/PlayerAppPrompt';
import './player.css';

/** The athlete workspace's four destinations, in the mobile dock's order (`WorkspaceTab`). */
export const PLAYER_TABS = [
  { view: 'home', label: 'Home', icon: 'home' },
  { view: 'coach', label: 'Coach', icon: 'forum' },
  { view: 'workouts', label: 'Workouts', icon: 'directions_run' },
  { view: 'stats', label: 'Stats', icon: 'bar_chart' },
] as const;
export type PlayerView = typeof PLAYER_TABS[number]['view'];

/** Links saved before the four-tab workspace keep opening the destination that replaced them. */
const LEGACY_VIEWS: Record<string, PlayerView> = {
  profile: 'stats', aiCoach: 'coach', training: 'workouts', drills: 'workouts', leaderboards: 'home', feed: 'home',
};
/** Where a player lands when a link names no page: their profile, the testing report on Stats. */
export const PLAYER_LANDING_VIEW: PlayerView = 'stats';
export function canonicalPlayerView(raw: string | null | undefined): PlayerView {
  const tab = PLAYER_TABS.find(item => item.view === raw);
  return tab ? tab.view : LEGACY_VIEWS[raw || ''] || PLAYER_LANDING_VIEW;
}

/**
 * Parameters that select a page inside one tab. A dock tap always opens that tab's root, so a
 * personal-workout conversation opened in the hub never follows the athlete to another tab.
 */
export const PLAYER_SUBROUTE_KEYS = ['drill', 'session', 'rep', 'from', 'screen', 'page', 'personalConversation', 'personalWorkout'] as const;

/**
 * A sheet covers the dock, so the only way to change page under one is the browser's Back or
 * Forward. The sheet closes then, instead of staying open (and holding the page still) over a
 * page it does not belong to.
 */
export function useCloseOnHistoryNavigation(onClose: () => void) {
  useEffect(() => {
    window.addEventListener('popstate', onClose);
    return () => window.removeEventListener('popstate', onClose);
  }, [onClose]);
}

/** Only social route context crosses from the player portal into Community. */
export function communityPath(search = '', pathname = '/feed') {
  const source = new URLSearchParams(search), next = new URLSearchParams();
  for (const key of ['preview', 'organizationId', 'viewAsPlayerId', 'activity', 'connect', 'panel']) {
    const value = source.get(key);
    if (value) next.set(key, value);
  }
  return `${pathname}${next.size ? `?${next}` : ''}`;
}

export function playerTabPath(view: string, search = '', pathname = '/athlete') {
  const fromCommunity = pathname === '/feed' || pathname === '/feed.html';
  if (view === 'feed') return communityPath(search, fromCommunity ? pathname : '/feed');
  // Admin athlete previews never become self-player navigation.
  if (fromCommunity && new URLSearchParams(search).has('viewAsPlayerId')) return communityPath(search, pathname);
  const params = fromCommunity ? new URLSearchParams() : new URLSearchParams(search);
  params.set('view', view);
  if (fromCommunity && new URLSearchParams(search).get('preview') === '1') params.set('preview', '1');
  for (const key of PLAYER_SUBROUTE_KEYS) params.delete(key);
  return `${fromCommunity ? '/athlete' : pathname}?${params}`;
}

type PlayerChrome = { initials?: string; onSignOut?: () => void; onAccountSettings?: () => void; onReturnHome?: () => void };
const PlayerChromeContext = createContext<PlayerChrome>({});

function AccountMenu() {
  const { initials, onSignOut, onAccountSettings, onReturnHome } = useContext(PlayerChromeContext);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  if (!onSignOut && !onAccountSettings && !onReturnHome) return null;
  const choose = (action: () => void) => () => { setOpen(false); action(); };
  return <div className="v4-account" ref={root}>
    <button type="button" className="v4-account-button" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {initials || <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 7 0 0 1 16 0" />
      </svg>}
    </button>
    {open && <div className="v4-account-menu" role="menu">
      {onAccountSettings && <button type="button" role="menuitem" data-player-journey="settings" onClick={choose(onAccountSettings)}><span className="material-symbols-outlined" aria-hidden="true">account_circle</span>Account settings</button>}
      {onReturnHome && <button type="button" role="menuitem" data-player-journey="home" onClick={choose(onReturnHome)}><span className="material-symbols-outlined" aria-hidden="true">home</span>Return to home</button>}
      {onSignOut && <button type="button" role="menuitem" onClick={choose(onSignOut)}><span className="material-symbols-outlined" aria-hidden="true">logout</span>Sign out</button>}
    </div>}
  </div>;
}

type PlayerHeaderProps = { title: string; onBack?: () => void; backLabel?: string; children?: ReactNode };

function TrainingAppLink() {
  return <a className="primary-cta training-app-link" href={appStoreUrl} target="_blank" rel="noopener noreferrer"
    aria-label="Start Training · PoseTek on the App Store">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </svg>
    Start Training
  </a>;
}

export function PlayerTabPrompt({ onClose, onContinue }: { onClose: () => void; onContinue: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useCloseOnHistoryNavigation(onClose);
  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  return <dialog ref={dialog} className="player-app-dialog" aria-labelledby="get-app-title" onCancel={onClose}
    onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="v4-confirm">
      <button type="button" className="app-dismiss" aria-label="Close" onClick={onClose}>×</button>
      <img src="/apple-touch-icon.png" width="56" height="56" alt="" />
      <h2 id="get-app-title">Get the PoseTek app</h2>
      <p>Train on your iPhone with your results and coach feedback. Sign in with the same email and password.</p>
      <AppStoreQr />
      <a className="primary-cta" href={appStoreUrl} target="_blank" rel="noopener noreferrer">Download on the App Store</a>
      <button type="button" onClick={onContinue}>Continue on the web</button>
    </div>
  </dialog>;
}

/**
 * The title and account control each destination renders at the top of its own content, as the
 * mobile `V4PlayerHeader` does. A tab root uses the large title; a page pushed inside a tab passes
 * `onBack` and gets the compact bar with a Back control.
 */
export function PlayerHeader({ title, onBack, backLabel = 'Back', children }: PlayerHeaderProps) {
  if (onBack) return <header className="v4-header v4-header-compact">
    <button type="button" className="v4-back" aria-label={backLabel} onClick={onBack}><span className="material-symbols-outlined" aria-hidden="true">chevron_left</span></button>
    <h1>{title}</h1>
    <div className="v4-header-actions">{children}</div>
  </header>;
  return <header className="v4-header">
    <h1>{title}</h1>
    <div className="v4-header-actions">{children}<AccountMenu /></div>
  </header>;
}

type PlayerShellProps = PlayerChrome & {
  activeView: string;
  children: ReactNode;
  /** Renders the large tab header above the content, for a page that does not render its own. */
  title?: string;
  search?: string;
  pathname?: string;
  onNavigate?: (view: string) => void;
  navigationDisabled?: boolean;
  /** Only for an athlete in their own workspace, never staff, samples or the shared feed. */
  showTrainingLink?: boolean;
  /** A full-screen page inside a tab (a running workout) hides the dock, as the app does. */
  hideDock?: boolean;
  className?: string;
  mainClassName?: string;
  onPlayerAction?: (event: MouseEvent<HTMLDivElement>) => void;
};

/** The app's `LogoutConfirmationView`: signing out always asks first. */
function SignOutConfirmation({ onSignOut, onCancel }: { onSignOut: () => void; onCancel: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null);
  useCloseOnHistoryNavigation(onCancel);
  useEffect(() => {
    cancel.current?.focus();
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [onCancel]);
  return <div className="v4-sheet-backdrop" onClick={event => { if (event.target === event.currentTarget) onCancel(); }}>
    <div className="v4-confirm" role="alertdialog" aria-modal="true" aria-labelledby="v4-sign-out-title" aria-describedby="v4-sign-out-detail">
      <span className="material-symbols-outlined v4-confirm-icon" aria-hidden="true">logout</span>
      <h2 id="v4-sign-out-title">Sign out?</h2>
      <p id="v4-sign-out-detail">You'll need to sign back in to reach your roster.</p>
      <button type="button" className="v4-confirm-destructive" onClick={onSignOut}>Sign Out</button>
      <button type="button" ref={cancel} onClick={onCancel}>Cancel</button>
    </div>
  </div>;
}

export default function PlayerShell({ activeView, children, title, search = '', pathname = '/athlete', onNavigate, onSignOut, onAccountSettings, onReturnHome, initials, navigationDisabled = false, showTrainingLink = false, hideDock = false, className = '', mainClassName = '', onPlayerAction }: PlayerShellProps) {
  const active = canonicalPlayerView(activeView);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const askToSignOut = onSignOut ? () => setConfirmingSignOut(true) : undefined;
  const navigate = (event: MouseEvent<HTMLAnchorElement>, view: string) => {
    if (navigationDisabled) { event.preventDefault(); return; }
    if (onNavigate && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault(); onNavigate(view);
    }
  };
  return <PlayerChromeContext.Provider value={{ initials, onSignOut: askToSignOut, onAccountSettings, onReturnHome }}>
    <div className={`pt-pose pt-player${className ? ` ${className}` : ''}`} onClickCapture={onPlayerAction}>
      <main className={`player-main${mainClassName ? ` ${mainClassName}` : ''}`}>
        {title && <PlayerHeader title={title} />}
        {children}
      </main>
      {!hideDock && <div className="player-dock">
        <nav className="player-bottom-nav" aria-label="Player tabs">
          {PLAYER_TABS.map(tab => <Link key={tab.view} to={playerTabPath(tab.view, search, pathname)} data-player-journey={tab.view} aria-current={active === tab.view ? 'page' : undefined} aria-disabled={navigationDisabled || undefined} onClick={event => navigate(event, tab.view)}>
            <span className="material-symbols-outlined" aria-hidden="true">{tab.icon}</span><span>{tab.label}</span>
          </Link>)}
        </nav>
        {showTrainingLink && <TrainingAppLink />}
      </div>}
      {confirmingSignOut && onSignOut && <SignOutConfirmation onSignOut={() => { setConfirmingSignOut(false); onSignOut(); }} onCancel={() => setConfirmingSignOut(false)} />}
    </div>
  </PlayerChromeContext.Provider>;
}

/** Initials for the account control, matching the app's `SocialFormat.initials`. */
export function playerInitials(name: string | null | undefined) {
  return (name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(word => [...word][0]).join('');
}
