/** Recovered from deployment 6aa9b6f0d8faf6177db8fd97. See PROVENANCE.md. */
import * as React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { auth } from "../../lib/firebase";
import { callSocial, ownerStillHasFeedAccess } from "./api";
import { accessRevoked, completedVideoReview, moderationActions, formatMeasurement, mergeActivities, initials, formatDate, commentCountText, openReportAge } from "./model";
import PlayerShell, { playerTabPath } from "../athlete-portal/player/PlayerShell";
import { communityPanel, communityPanelPath, communityPersonPath } from "./navigation";
import { coachWorkspacePath } from "../../lib/coach-navigation";
import { loadAccountAccess } from "../../lib/account-access";
import AuthenticatedOrganizationHeader from "../organization/AuthenticatedOrganizationHeader";
import { getClubContext } from "../../lib/organization-data";
import "./feed.css";
import "../../styles/pose-portal.css";
import "./feed-cascade.css";

var sampleContext = {
  uid: `sample`,
  playerId: `sample`,
  name: `Alex Morgan`,
  organizationId: `sample`,
  organizationName: `Vacaville United Soccer Club`,
  teamId: `sample-team`,
  teamName: `Boys · Coach Niall`,
  staff: false,
  admin: false,
  enabled: true,
  sharingRevision: null,
  preferences: {
    shareWorkouts: false,
    audience: `organization`,
    automatic: true,
    videos: false
  }
};
var sampleActivityDefaults = {
  playerId: `example`,
  authorUid: null,
  teamName: `Boys · Coach Niall`,
  mine: false,
  audience: `organization`,
  hidden: false,
  liked: false,
  comments: 0,
  partial: false,
  canViewVideo: false,
  score: null
};
var sampleActivities = [
  {
    ...sampleActivityDefaults,
    id: `sample-1`,
    authorName: `Jamie Rivera`,
    title: `Shooting session`,
    subtitle: `12 measured reps`,
    kind: `session`,
    occurredAt: Date.now() - 3600000,
    metrics: [
      {
        label: `Reps`,
        value: 12,
        unit: ``
      },
      {
        label: `Best`,
        value: 58.4,
        unit: `mph`
      },
      {
        label: `Average`,
        value: 53.2,
        unit: `mph`
      }
    ],
    chart: [
      43,
      48,
      46,
      51,
      50,
      55,
      53,
      51,
      56,
      54,
      58.4,
      57
    ],
    drill: `shooting`,
    repCount: 12,
    kudos: 8
  },
  {
    ...sampleActivityDefaults,
    id: `sample-2`,
    authorName: `Sam Chen`,
    title: `Build strength. Move faster.`,
    subtitle: `Split squat · Calf raises · Lateral bounds`,
    kind: `workout`,
    occurredAt: Date.now() - 7200000,
    metrics: [
      {
        label: `Drills`,
        value: 3,
        unit: ``
      },
      {
        label: `Sets`,
        value: 9,
        unit: ``
      },
      {
        label: `Active time`,
        value: 24,
        unit: `min`
      }
    ],
    chart: [],
    drill: null,
    repCount: 0,
    kudos: 5
  },
  {
    ...sampleActivityDefaults,
    id: `sample-3`,
    authorName: `Taylor Brooks`,
    teamName: `Girls · Coach Niall`,
    title: `Vertical jump session`,
    subtitle: `6 measured reps`,
    kind: `session`,
    occurredAt: Date.now() - 86400000,
    metrics: [
      {
        label: `Reps`,
        value: 6,
        unit: ``
      },
      {
        label: `Best`,
        value: 22.8,
        unit: `in`
      },
      {
        label: `Average`,
        value: 21.4,
        unit: `in`
      }
    ],
    chart: [
      20,
      21,
      20.8,
      22,
      22.8,
      21.9
    ],
    drill: `jump`,
    repCount: 6,
    kudos: 11
  }
];
var feedScopes = [
  [`all`, `All activity`],
  [`team`, `My team`],
  [`organization`, `My organization`],
  [`friends`, `Friends`],
  [`mine`, `My activity`]
];
var audienceLabels = {
  organization: `Organization + friends`,
  team: `Team only`,
  friends: `Friends only`,
  private: `Only me`
};
const outdoorAudienceLabels = { ...audienceLabels, organization: 'My organization', friends: 'Friends in my organization' };
function Icon({ name }) {
  return <span className={`material-symbols-outlined`} aria-hidden={`true`}>
    {name}
  </span>;
}
function FeedPage(props) {
  const query = new URLSearchParams(useLocation().search);
  // Switching viewer or entering a sample must unmount the previous viewer's data and controls.
  const scope = [query.get("preview"), query.get("viewAsPlayerId"), props.organizationId || query.get("organizationId")];
  return <CommunityView key={JSON.stringify(scope)} {...props} />;
}

function CommunityView({ embedded = false, organizationId: workspaceOrganizationId, onNavigatePlayer }) {
  let location = useLocation();
  let navigate = useNavigate();
  let query = new URLSearchParams(location.search);
  let preview = query.get(`preview`) === `1`;
  let viewAsPlayerId = query.get(`viewAsPlayerId`) || void 0;
  let athletePreview = !!viewAsPlayerId;
  let organizationId = workspaceOrganizationId || query.get(`organizationId`) || void 0;
  let linkedPlayer = query.get(`connect`) || void 0;
  let activityId = query.get(`activity`) || void 0;
  let [context, setContext] = React.useState(preview ? sampleContext : null);
  let [status, setStatus] = React.useState(preview ? `ready` : `loading`);
  let [error, setError] = React.useState(``);
  let [scope, setScope] = React.useState(`all`);
  let requestedPanel = communityPanel(location.search);
  const withdrawalOnly = context?.enabled === false && !!context.playerId && !context.admin;
  let panel = withdrawalOnly ? `settings` : requestedPanel === `moderation` && !context?.admin ? `feed` : requestedPanel;
  let setPanel = next => navigate(communityPanelPath(location.pathname, location.search, next));
  let [activities, setActivities] = React.useState(preview ? sampleActivities : []);
  let [cursor, setCursor] = React.useState(null);
  let [loading, setLoading] = React.useState(false);
  let authRequest = React.useRef(0);
  let feedRequest = React.useRef(0);
  let authReturnTo = React.useRef(location.pathname + location.search);
  authReturnTo.current = location.pathname + location.search;
  React.useEffect(() => {
    if (!embedded) document.title = `Community | PoseTek`;
  }, [embedded]);
  React.useEffect(() => {
    if (embedded || preview || !context?.staff || context.admin || context.playerId || athletePreview) return;
    let current = true;
    const uid = auth.currentUser?.uid;
    // Managers retain their existing staff feed; only coaches use the new
    // workspace's Community tab. Social context groups both roles as staff.
    void getClubContext(context.organizationId).then(club => {
      if (current && uid && auth.currentUser?.uid === uid && club.role === `coach`) {
        navigate(coachWorkspacePath(location.search, { view: `community`, orgId: context.organizationId || undefined, organizationId: undefined }), { replace: true });
      }
    }).catch(() => { /* The social endpoint still enforces the current feed scope. */ });
    return () => { current = false; };
  }, [embedded, preview, context, athletePreview, navigate, location.search]);
  /* oxlint-disable react/set-state-in-effect -- Preserve deployed state resets before loading a different viewer, audience, or directory. */
  /* oxlint-disable react-hooks/exhaustive-deps -- These refs are request counters, not DOM nodes; cleanup must invalidate their latest values. */
  React.useEffect(() => {
    if (preview)
      return;
    let t = true;
    let r = auth.onAuthStateChanged(r => {
      let i = ++authRequest.current;
      ++feedRequest.current;
      setActivities([]);
      setContext(null);
      setError(``);
      setStatus(`loading`);
      if (!r) {
        navigate(`/signin?returnTo=` + encodeURIComponent(authReturnTo.current), {
          replace: true
        });
        return;
      }
      callSocial(`getSocialContext`, {
        organizationId: organizationId,
        viewAsPlayerId: viewAsPlayerId
      }).then(e => {
        if (t && authRequest.current === i) {
          setContext(e);
          setStatus(`ready`);
        }
      }).catch(async e => {
        // Independent coaches have no social organization. Resolve their existing
        // account before showing the player feed's error chrome on a legacy link.
        if (!embedded && !athletePreview && t && authRequest.current === i) {
          try {
            const access = await loadAccountAccess(r, () => t && authRequest.current === i);
            if (t && authRequest.current === i && access.kind === `active` && access.role === `independent`) {
              navigate(coachWorkspacePath(authReturnTo.current.split(`?`)[1] || ``, { view: `community` }), { replace: true });
              return;
            }
          } catch { /* Keep the original access error if the account cannot be resolved. */ }
        }
        if (t && authRequest.current === i) {
          setError(e.message);
          setStatus(`error`);
        }
      });
    });
    return () => {
      t = false;
      ++authRequest.current;
      ++feedRequest.current;
      r();
    };
  }, [
    preview,
    embedded,
    organizationId,
    viewAsPlayerId,
    navigate,
    location.pathname
  ]); /* oxlint-enable react/set-state-in-effect */
  /* oxlint-enable react-hooks/exhaustive-deps */
  const onAccessError = React.useCallback((error, deniedActivityId) => {
    if (!accessRevoked(error)) return;
    ++feedRequest.current;
    setActivities(current => deniedActivityId ? current.filter(card => card.id !== deniedActivityId) : []);
    if (!deniedActivityId) setCursor(null);
    setLoading(false);
    setError(error.message);
  }, []);
  let loadFeed = React.useCallback(async (e = null) => {
    if (preview) {
      setActivities(sampleActivities.filter(e => scope !== `mine` || e.mine));
      return;
    }
    let t = ++feedRequest.current;
    setLoading(true);
    setError(``);
    try {
      let n = activityId ? {
        items: [await callSocial(`getSocialActivity`, {
          id: activityId,
          organizationId: organizationId,
          viewAsPlayerId: viewAsPlayerId
        })],
        cursor: null
      } : await callSocial(`getSocialFeed`, {
        scope: scope,
        cursor: e,
        organizationId: organizationId,
        viewAsPlayerId: viewAsPlayerId
      });
      if (t === feedRequest.current) {
        setActivities(t => e ? mergeActivities(t, n.items) : n.items);
        setCursor(n.cursor);
      }
    }
    catch (e) {
      if (t === feedRequest.current) {
        if (accessRevoked(e)) onAccessError(e);
        else setError(e.message);
      }
    }
    finally {
      if (t === feedRequest.current) {
        setLoading(false);
      }
    }
  }, [
    scope,
    preview,
    organizationId,
    activityId,
    viewAsPlayerId,
    onAccessError
  ]);
  /* oxlint-disable react/set-state-in-effect -- Preserve deployed state resets before loading a different viewer, audience, or directory. */
  /* oxlint-disable react-hooks/exhaustive-deps -- These refs are request counters, not DOM nodes; cleanup must invalidate their latest values. */
  React.useEffect(() => {
    if (panel === "feed" && context && context.enabled !== false) {
      setActivities([]);
      setCursor(null);
      loadFeed();
    }
    return () => {
      ++feedRequest.current;
    };
  }, [context, loadFeed, panel]); /* oxlint-enable react/set-state-in-effect */
  /* oxlint-enable react-hooks/exhaustive-deps */
  let feedUrl = location.pathname + (location.search || ``);
  let athleteUrl = e => athletePreview ? feedUrl : playerTabPath(e, location.search, location.pathname);
  let staffOnly = !!context && (context.staff || context.admin) && !context.playerId;
  let sharedPlayerShell = !embedded && !athletePreview && !staffOnly;
  let sharedChrome = sharedPlayerShell || embedded;
  let Content = sharedChrome ? `section` : `main`;
  let tabs = staffOnly ? [
    [
      feedUrl,
      `home`,
      `Home`
    ],
    [
      `/organization`,
      `groups`,
      `Club`
    ],
    [
      context?.admin ? `/admin` : `/roster`,
      `dashboard`,
      context?.admin ? `Admin` : `Roster`
    ]
  ] : [
    [
      feedUrl,
      `home`,
      `Home`
    ],
    [
      athleteUrl(`drills`),
      `sports_soccer`,
      `Drills`
    ],
    [
      athleteUrl(`training`),
      `fitness_center`,
      `Training`
    ],
    [
      athleteUrl(`leaderboards`),
      `leaderboard`,
      `Leaderboards`
    ],
    [
      athleteUrl(`stats`),
      `person`,
      `You`
    ]
  ];
  let content = <div className={embedded ? `social-app social-embedded social-coach` : sharedPlayerShell ? `social-app social-embedded` : `pt-pose social-app`}>
    {!sharedChrome && <AuthenticatedOrganizationHeader enabled={!preview && !athletePreview && !!context?.staff && !context?.admin} orgId={organizationId || context?.organizationId} teamId={query.get(`teamId`) || undefined} onSignOut={() => { void auth.signOut().then(() => navigate(`/signin`)).catch(() => setError(`Sign out failed. Try again.`)); }}><header className={`social-header`}>
      <Link className={`social-brand`} to={feedUrl}>
        {`POSETEK`}
        <span>
          {`●`}
        </span>
      </Link>
      <span className={`social-header-label`}>
        {`THE WORK. TOGETHER.`}
      </span>
      <div className={`social-header-actions`}>
        <button aria-label={`Find people`} onClick={() => setPanel(`people`)}>
          <Icon name={`person_add`} />
        </button>
        <button aria-label={`Sharing settings`} onClick={() => setPanel(`settings`)}>
          <Icon name={`tune`} />
        </button>
        <Link className={`social-avatar small`} aria-label={`Your profile`} to={athleteUrl(`stats`)}>
          {initials(context?.name || `You`)}
        </Link>
      </div>
    </header></AuthenticatedOrganizationHeader>}
    <div className={`social-layout`}>
      {!sharedChrome && <aside className={`social-sidebar`}>
        <div className={`social-club-mark`}>
          <Icon name={`sports_soccer`} />
        </div>
        <p className={`social-eyebrow`}>
          {`Your community`}
        </p>
        <h2>
          {context?.organizationName || `PoseTek athletes`}
        </h2>
        <p>
          {context?.teamName || `A little stronger, together.`}
        </p>
        <nav aria-label={`Community`}>
          <button aria-current={panel === `feed` ? `page` : void 0} onClick={() => setPanel(`feed`)}>
            <Icon name={`home`} />
            {`Activity feed`}
          </button>
          <button aria-current={panel === `people` ? `page` : void 0} onClick={() => setPanel(`people`)}>
            <Icon name={`group`} />
            {`People & friends`}
          </button>
          <button aria-current={panel === `settings` ? `page` : void 0} onClick={() => setPanel(`settings`)}>
            <Icon name={`tune`} />
            {`Sharing settings`}
          </button>
          {context?.admin && <button onClick={() => setPanel(`moderation`)}>
            <Icon name={`flag`} />
            {`Reports`}
          </button>}
        </nav>
        <Link className={`social-coach-link`} to={staffOnly ? `/organization` : athleteUrl(`aiCoach`)}>
          <Icon name={`auto_awesome`} />
          <span>
            {`Make your next rep count.`}
            <strong>
              {staffOnly ? `Open your organization ↗` : `Ask your AI Coach ↗`}
            </strong>
          </span>
        </Link>
        {context?.staff && <Link to={`/organization`}>
          {`Back to organization →`}
        </Link>}
        {!preview && <button className={`social-signout`} onClick={() => void auth.signOut()}>
          {`Sign out`}
        </button>}
      </aside>}
      <Content className={`social-main`}>
        {sharedChrome && <nav className="social-toolbar" aria-label="Community sections">
          {!withdrawalOnly && <button aria-current={panel === `feed` ? `page` : undefined} onClick={() => setPanel(`feed`)}><Icon name="dynamic_feed" /><span>Activity</span></button>}
          {!withdrawalOnly && <button aria-current={panel === `people` ? `page` : undefined} onClick={() => setPanel(`people`)}><Icon name="person_add" /><span>Find people</span></button>}
          <button aria-current={panel === `settings` ? `page` : undefined} onClick={() => setPanel(`settings`)}><Icon name="tune" /><span>Sharing settings</span></button>
          {context?.admin && <button aria-current={panel === `moderation` ? `page` : undefined} onClick={() => setPanel(`moderation`)}><Icon name="flag" /><span>Reports</span></button>}
        </nav>}
        {context?.adminViewer && <AdminDirectory organizationId={context.organizationId || ``} selectedPlayer={viewAsPlayerId || ``} onSwitch={() => {
          ++feedRequest.current;
          setActivities([]);
          setCursor(null);
          setScope(`all`);
        }} />}
        {athletePreview && <p className={`social-notice`} role={`status`}>
          {`Read-only athlete preview · `}
          {context?.name || `Loading athlete`}
          {` · Account actions are disabled. `}
          <Link to={`/admin`}>
            {`Back to admin`}
          </Link>
        </p>}
        {preview && <p className={`social-notice`}>
          {`Design preview · sample activity · no account changes`}
        </p>}
        {status === `loading` && <div className={`social-empty`} role={`status`}>
          {`Loading your community…`}
        </div>}
        {error && <div className={`social-error`} role={`alert`}>
          {error}
          <button onClick={() => status === `error` ? window.location.reload() : void loadFeed()}>
            {`Try again`}
          </button>
        </div>}
        {context && <>
          {panel === `feed` && <>
            <div className={`social-heading`}>
              <div>
                {!embedded && <p className={`social-eyebrow`}>
                  {`Show up. Put in the work.`}
                </p>}
                {embedded ? <h2>Community activity</h2> : <h1>Better together<span>.</span></h1>}
                <p>
                  {`The latest from your training community.`}
                </p>
              </div>
              <button aria-label={`Refresh activity`} disabled={loading} onClick={() => void loadFeed()}>
                <Icon name={`refresh`} />
              </button>
            </div>
            {!sharedChrome && <div className={`social-mobile-links`}>
              <button onClick={() => setPanel(`people`)}>
                <Icon name={`group`} />
                {`Find friends`}
              </button>
              <Link to={staffOnly ? `/organization` : athleteUrl(`aiCoach`)}>
                <Icon name={`auto_awesome`} />
                {staffOnly ? `Organization` : `AI Coach`}
              </Link>
            </div>}
            <nav className={`social-filters`} aria-label={`Activity audience`}>
              {feedScopes.map(([e, t]) => <button aria-pressed={e === scope} onClick={() => {
                setScope(e);
                if (activityId) {
                  navigate(communityPanelPath(location.pathname, location.search, `feed`));
                }
              }} key={e}>
                {t}
              </button>)}
            </nav>
            <div className={`social-feed`} aria-busy={loading}>
              {activities.map(e => <ActivityCard onAccessError={onAccessError} activity={e} shareWorkouts={context.preferences.shareWorkouts === true} sharingRevision={context.sharingRevision} organizationId={organizationId} preview={preview} onChange={e => setActivities(t => t.map(t => t.id === e.id ? e : t))} onPerson={e => {
                if (embedded && onNavigatePlayer) onNavigatePlayer(e);
                else navigate(communityPersonPath(location.pathname, location.search, e));
              }} key={`${context.uid}:${e.id}`} />)}
            </div>
            {loading && <div className={`social-skeleton`} role={`status`}>
              {`Loading activity…`}
            </div>}
            {!loading && !activities.length && !error && <div className={`social-empty`}>
              <Icon name={`sports_soccer`} />
              <h2>
                {`Your next chapter starts here.`}
              </h2>
              <p>
                {scope === `team` && !context.teamId && !context.staff ? `You are not assigned to a team yet. Your organization feed is still available.` : scope === `friends` ? `Connect with a friend to see their training here.` : `Finished workouts and measured sessions will appear here as your community trains.`}
              </p>
              <button onClick={() => setPanel(`people`)}>
                {`Meet your community`}
              </button>
            </div>}
            {cursor && <button className={`social-load`} disabled={loading} onClick={() => void loadFeed(cursor)}>
              {`Load more activity`}
            </button>}
            {!!activities.length && !cursor && !loading && <p className={`social-end`}>
              {`You’re all caught up. Time to put in the work.`}
            </p>}
          </>}
          {panel === `people` && <People context={context} linkedPlayer={linkedPlayer} preview={preview} organizationId={organizationId} key={context.uid + (organizationId || ``) + (linkedPlayer || ``)} />}
          {panel === `settings` && <SharingSettings context={context} preview={preview} organizationId={organizationId} onSave={(preferences, sharingRevision) =>
            setContext(current => current === context ? { ...current, preferences, sharingRevision } : current)
          } key={`${context.uid}:${organizationId || ``}`} />}
          {panel === `moderation` && context.admin && <Moderation key={JSON.stringify([context.uid, organizationId])} organizationId={organizationId} />}
        </>}
      </Content>
      {!sharedChrome && <aside className={`social-right`}>
        <p className={`social-eyebrow`}>
          {`Small steps. Real progress.`}
        </p>
        <h2>
          {`Your work inspires someone else.`}
        </h2>
        <p>
          {`A session. A new best. One more rep. Show your team what you’re working on.`}
        </p>
        <Link className={`social-primary`} to={staffOnly ? `/organization` : athleteUrl(`training`)}>
          {staffOnly ? `Open your organization` : `Open your training`}
          {` `}
          <span>
            {`↗`}
          </span>
        </Link>
        <div className={`social-right-note`}>
          <Icon name={`verified_user`} />
          <p>
            {`Your activity stays with your chosen audience. You’re in control of what you share.`}
          </p>
          <button onClick={() => setPanel(`settings`)}>
            {`Manage sharing →`}
          </button>
        </div>
      </aside>}
    </div>
    {!sharedChrome && <nav className={`social-bottom`} aria-label={staffOnly ? `Staff navigation` : `Athlete preview navigation`}>
      {tabs.map(([e, t, n]) => <Link to={e} aria-current={n === `Home` ? `page` : void 0} onClick={() => {
        if (n === `Home`) {
          setPanel(`feed`);
        }
      }} key={n}>
        <Icon name={t} />
        <span>
          {n}
        </span>
      </Link>)}
    </nav>}
  </div>;
  return sharedPlayerShell ? <PlayerShell activeView="home" title="Home" search={location.search} pathname={location.pathname} className="player-community" navigationDisabled={!context} onSignOut={preview ? undefined : () => { void auth.signOut(); }} onNavigate={view => {
    if (view === `home`) setPanel(`feed`);
    else navigate(athleteUrl(view));
    window.scrollTo({ top: 0 });
  }}>{content}</PlayerShell> : content;
}
function useReviewVideo(media, setMedia) {
  const videoRef = React.useRef(null);
  React.useEffect(() => {
    const video = videoRef.current;
    if (!media || !video) return;
    video.src = media.url;
    const clear = () => setMedia(current => current === media ? null : current);
    const onVisibility = () => { if (document.hidden || Date.now() >= media.expiresAt) clear(); };
    const timer = window.setTimeout(clear, Math.min(5 * 60 * 1000, Math.max(0, media.expiresAt - Date.now())));
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [media, setMedia]);

  return videoRef;
}

function OwnerVideoReview({ activity, organizationId, busy, runAction, onPreview, onNotice }) {
  const [media, setMedia] = React.useState(null);
  const [played, setPlayed] = React.useState(false);
  const videoRef = useReviewVideo(media, setMedia);
  const request = { id: activity.id, expectedUid: activity.authorUid, organizationId };

  async function preview() {
    onPreview();
    onNotice("");
    setPlayed(false);
    const result = await callSocial("getSocialMedia", { ...request, action: "previewForReview" });
    if (!result.url || !result.repId || !result.previewToken || !Number.isSafeInteger(result.expiresAt) || result.expiresAt <= Date.now()) {
      throw new Error("This recording is unavailable. Reload and try again.");
    }
    if (!document.hidden) setMedia(result);
  }

  async function submit() {
    if (!media || !played) return;
    const { repId, expiresAt, previewToken } = media;
    setMedia(null);
    if (expiresAt <= Date.now()) throw new Error("Open a fresh preview before submitting.");
    const result = await callSocial("getSocialMedia", { ...request, action: "submitForReview", repId, expiresAt, previewToken });
    const messages = {
      pending: "Video awaiting review. Your Community audience cannot watch it yet.",
      approved: "This video is approved for your current sharing audience.",
      rejected: "This video was declined and is private in Community.",
    };
    if (!Object.hasOwn(messages, result?.status)) throw new Error("The server did not confirm the video review request.");
    onNotice(messages[result.status]);
  }

  return <>
    <p>Play this saved rep before submitting it to let a PoseTek moderator watch it. Your Community audience can watch only after approval, while your video sharing is on.</p>
    {!media ? <button type="button" disabled={busy} onClick={() => void runAction(preview, "review")}>Preview video for review</button> : <>
      <video className="social-video" ref={videoRef} controls playsInline preload="metadata"
        onTimeUpdate={event => { if (event.currentTarget.played.length > 0) setPlayed(true); }}
        onError={() => { setMedia(null); onNotice("Playback failed. Open a fresh preview."); }} />
      <button type="button" disabled={busy || !played} onClick={() => void runAction(submit, "review")}>Submit video for review</button>
      <button type="button" disabled={busy} onClick={() => setMedia(null)}>Cancel</button>
    </>}
  </>;
}

function ActivityCard({ activity, shareWorkouts = false, sharingRevision, organizationId, preview, onChange, onPerson, onAccessError }) {
  const location = useLocation();
  let viewAsPlayerId = new URLSearchParams(location.search).get(`viewAsPlayerId`) || void 0;
  const outdoor = !!(activity.outdoorActivity || activity.outdoorAudience);
  let [busy, setBusy] = React.useState(false);
  let [error, setError] = React.useState(``);
  let [commentsOpen, setCommentsOpen] = React.useState(false);
  let [videoUrl, setVideoUrl] = React.useState(``);
  let [videoNotice, setVideoNotice] = React.useState(``);
  let [notice, setNotice] = React.useState(``);
  let mounted = React.useRef(true);
  let viewerUid = auth.currentUser?.uid;
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const handleError = (error, operation) => {
    if (!mounted.current) return;
    if (accessRevoked(error, operation)) onAccessError?.(error);
    else setError(error.message);
  };
  let runAction = async (e, operation) => {
    if (!busy) {
      if (preview || viewAsPlayerId) {
        setNotice(viewAsPlayerId ? `Athlete previews are read-only.` : `Sample preview. Sign in to interact with real activity.`);
        return;
      }
      setBusy(true);
      setError(``);
      try {
        await e();
      }
      catch (e) {
        if (operation === "review" && accessRevoked(e, operation) && mounted.current) {
          const active = await ownerStillHasFeedAccess(e, activity.authorUid, organizationId);
          if (mounted.current && auth.currentUser?.uid === viewerUid) onAccessError?.(e, active ? activity.id : undefined);
        } else handleError(e, operation);
      }
      finally {
        if (mounted.current) {
          setBusy(false);
        }
      }
    }
  };
  let refreshActivity = async () => {
    let n = await callSocial(`getSocialActivity`, {
      id: activity.id,
      organizationId: organizationId,
      viewAsPlayerId: viewAsPlayerId
    });
    if (mounted.current && auth.currentUser?.uid === viewerUid) {
      if (!n.canViewVideo) setVideoUrl("");
      onChange(n);
    }
  };
  let chartMaximum = Math.max(...activity.chart, 1);
  return <article className={`social-card`}>
    <div className={`social-card-author`}>
      <button className={`social-avatar`} onClick={() => onPerson(activity.playerId)} aria-label={`View ${activity.authorName}`}>
        {initials(activity.authorName)}
      </button>
      <div>
        <button className={`social-author-name`} onClick={() => onPerson(activity.playerId)}>
          {activity.authorName}
        </button>
        <p>
          {activity.teamName || `PoseTek athlete`}
        </p>
        <time dateTime={new Date(activity.occurredAt).toISOString()}>
          {formatDate(activity.occurredAt)}
        </time>
      </div>
      <span className={`social-activity-icon`}>
        <Icon name={activity.kind === `workout` ? `fitness_center` : `sports_soccer`} />
      </span>
    </div>
    <h2>
      {activity.title}
    </h2>
    <p className={`social-card-subtitle`}>
      {activity.subtitle}
      {activity.partial ? ` · Finished with partial work` : ``}
    </p>
    <div className={`social-metrics`}>
      {activity.metrics.map(e => <div key={e.label}>
        <span>
          {e.label}
        </span>
        <strong>
          {formatMeasurement(e.value, e.unit)}
        </strong>
      </div>)}
    </div>
    {activity.score !== null && <div className={`social-score`}>
      <Icon name={`insights`} />
      <span>
        <strong>
          {Math.round(activity.score)}
          {` benchmark rating`}
        </strong>
        {` · 100 = reference median for this metric`}
      </span>
    </div>}
    {activity.canViewVideo && videoUrl ? <video className={`social-video`} src={videoUrl} controls={true} playsInline={true} preload={`metadata`} onError={() => {
      setVideoUrl(``);
      setVideoNotice(`Video link expired or unavailable. Tap Watch saved rep to retry.`);
    }} /> : activity.chart.length > 0 ? <div className={`social-chart`} role={`img`} aria-label={`Last ${activity.chart.length} rep results: ${activity.chart.map(e => e.toFixed(1)).join(`, `)}`}>
      <div className={`social-chart-heading`}>
        <span>
          {`EVERY REP COUNTS`}
        </span>
        <Icon name={`trending_up`} />
      </div>
      <div className={`social-bars`}>
        {activity.chart.map((e, t) => <span style={{
          height: `${Math.max(8, e / chartMaximum * 100)}%`
        }} key={t} />)}
      </div>
      <div className={`social-chart-footer`}>
        <span>
          {`Rep by rep`}
        </span>
        <span>
          {activity.chart.length}
          {` recorded results`}
        </span>
      </div>
    </div> : <div className={`social-workout-art`}>
      <Icon name={`fitness_center`} />
      <span>
        {`WORK PUT IN.`}
      </span>
      <small>
        {`One session closer.`}
      </small>
    </div>}
    {activity.canViewVideo && !videoUrl && <button className={`social-watch`} disabled={busy} onClick={() => {
      if (!preview) {
        setBusy(true);
        setError(``);
        (async () => {
          let n = await callSocial(`getSocialMedia`, {
            id: activity.id,
            organizationId: organizationId,
            viewAsPlayerId: viewAsPlayerId
          });
          if (mounted.current && auth.currentUser?.uid === viewerUid) {
            setVideoUrl(n.url || ``);
            setVideoNotice(n.url ? `` : `No saved video is available for this rep.`);
          }
        })().catch(handleError).finally(() => setBusy(false));
      }
    }}>
      <Icon name={`play_circle`} />
      {`Watch saved rep`}
    </button>}
    {videoNotice && <p role={`status`}>
      {videoNotice}
    </p>}
    <div className={`social-engagement`}>
      <span className={`social-kudos-dot`}>
        {`↗`}
      </span>
      <span>
        {activity.kudos ? `${activity.kudos} gave kudos` : `Be the first to give kudos`}
      </span>
      <span>
        {activity.comments ? `${commentCountText(activity.comments, activity.commentsCountCapped)} comments` : activity.commentsCountCapped ? "Comments" : ""}
      </span>
    </div>
    <div className={`social-card-actions`}>
      <button disabled={busy || !!viewAsPlayerId} aria-pressed={activity.liked} onClick={() => void runAction(async () => {
        await callSocial(`setSocialKudos`, {
          id: activity.id,
          liked: !activity.liked,
          organizationId: organizationId,
          viewAsPlayerId: viewAsPlayerId
        });
        await refreshActivity();
      })}>
        <Icon name={`thumb_up`} />
        {`Kudos`}
      </button>
      <button aria-expanded={commentsOpen} onClick={() => setCommentsOpen(!commentsOpen)}>
        <Icon name={`chat_bubble`} />
        {`Comment`}
      </button>
      <button onClick={() => void runAction(async () => {
        await navigator.clipboard.writeText(`${window.location.origin}/feed?activity=${encodeURIComponent(activity.id)}`);
        setNotice(`Activity link copied. Your sharing settings still apply.`);
      })}>
        <Icon name={`ios_share`} />
        {`Share`}
      </button>
    </div>
    <details className={`social-card-options`}>
      <summary>
        {`Activity options`}
      </summary>
      {activity.mine && <>
        {activity.canSubmitVideoForReview === true && activity.authorUid && !preview && !viewAsPlayerId &&
          <OwnerVideoReview key={activity.authorUid} activity={activity} organizationId={organizationId}
            busy={busy} runAction={runAction} onPreview={() => setVideoUrl("")} onNotice={setNotice} />}
        <label>
          {`Audience`}
          <select disabled={busy || !!viewAsPlayerId || (!outdoor && !shareWorkouts)} value={activity.audience} onChange={n => void runAction(async () => {
            await callSocial(`setSocialVisibility`, {
              id: activity.id,
              audience: n.target.value,
              ...(!outdoor && { sharingDisclosureVersion: 1, expectedSharingRevision: sharingRevision }),
              organizationId: organizationId,
              viewAsPlayerId: viewAsPlayerId
            });
            await refreshActivity();
          })}>
            {Object.entries(activity.outdoorAudience ? outdoorAudienceLabels : audienceLabels).map(([e, t]) => <option value={e} key={e}>
              {t}
            </option>)}
          </select>
        </label>
        {activity.outdoorAudience && <p>Your iPhone audience is set to {outdoorAudienceLabels[activity.outdoorAudience]}. Feed settings can narrow who sees this activity.</p>}
        {!outdoor && <p>{shareWorkouts ? 'Your audience in Sharing settings limits who can see this activity.' : <>
          To share this activity, allow workout sharing in <Link to={communityPanelPath(location.pathname, location.search, 'settings')}>Sharing settings</Link>.
        </>}</p>}
        <button disabled={busy || !!viewAsPlayerId || (!outdoor && !shareWorkouts && activity.hidden)} onClick={() => void runAction(async () => {
          await callSocial(`setSocialVisibility`, {
            id: activity.id,
            hidden: !activity.hidden,
            ...(!outdoor && { sharingDisclosureVersion: 1, expectedSharingRevision: sharingRevision }),
            organizationId: organizationId,
            viewAsPlayerId: viewAsPlayerId
          });
          await refreshActivity();
        })}>
          {activity.hidden ? `Show activity again` : `Hide activity from others`}
        </button>
      </>}
      {activity.mine ? <button type="button" onClick={() => setCommentsOpen(true)}>
        Report a comment on this activity
      </button> : <ReportForm onAccessError={onAccessError} activityId={activity.id} organizationId={organizationId} readOnly={preview || !!viewAsPlayerId} />}
    </details>
    {commentsOpen && <Comments onAccessError={onAccessError} activity={activity} preview={preview} organizationId={organizationId} onChanged={refreshActivity} />}
    {notice && <p className={`social-notice`} role={`status`}>
      {notice}
    </p>}
    {error && <p className={`social-error`} role={`alert`}>
      {error}
    </p>}
  </article>;
}
function ReportForm({ activityId, commentId, organizationId, readOnly, onAccessError }) {
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState("");
  const [error, setError] = React.useState("");
  const submissionId = React.useRef(null);

  async function submit(event) {
    event.preventDefault();
    if (readOnly || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      submissionId.current ??= crypto.randomUUID();
      const result = await callSocial("reportSocialActivity", {
        id: activityId, ...(commentId && { commentId }), reason, submissionId: submissionId.current, organizationId,
      });
      if (result.ok !== true) throw new Error("The server did not confirm this report.");
      submissionId.current = null;
      setReason("");
      setNotice("Report sent to PoseTek.");
    } catch (error) {
      if (accessRevoked(error)) onAccessError?.(error);
      else setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit}>
    <label>
      {commentId ? "Why are you reporting this comment?" : "Report a problem"}
      <textarea required maxLength={500} disabled={busy || readOnly} value={reason} onChange={event => {
        submissionId.current = null;
        setNotice("");
        setReason(event.target.value);
      }} />
    </label>
    <button disabled={busy || readOnly}>Send report</button>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}
function Comments({ activity, organizationId, preview, onChanged, onAccessError }) {
  let viewAsPlayerId = new URLSearchParams(useLocation().search).get(`viewAsPlayerId`) || void 0;
  let [comments, setComments] = React.useState([]);
  let [cursor, setCursor] = React.useState(null);
  let [text, setText] = React.useState(``);
  let [error, setError] = React.useState(``);
  let [busy, setBusy] = React.useState(false);
  let pendingCommentId = React.useRef(``);
  let mounted = React.useRef(true);
  const handleError = React.useCallback(error => {
    if (!mounted.current) return;
    if (accessRevoked(error)) onAccessError?.(error);
    else setError(error.message);
  }, [onAccessError]);
  let loadComments = React.useCallback(async (r = null) => {
    if (preview)
      return;
    let i = await callSocial(`getSocialComments`, {
      id: activity.id,
      cursor: r,
      organizationId: organizationId,
      viewAsPlayerId: viewAsPlayerId
    });
    if (mounted.current) {
      setComments(e => r ? [...e, ...i.items] : i.items);
      setCursor(i.cursor);
    }
  }, [
    preview,
    activity.id,
    organizationId,
    viewAsPlayerId
  ]);
  React.useEffect(() => {
    mounted.current = true;
    loadComments().catch(handleError);
    return () => {
      mounted.current = false;
    };
  }, [loadComments, handleError]);
  let saveComment = async (e) => {
    setBusy(true);
    setError(``);
    try {
      await e();
      await loadComments();
      await onChanged();
    }
    catch (e) {
      handleError(e);
    }
    finally {
      if (mounted.current) {
        setBusy(false);
      }
    }
  };
  return <section className={`social-comments`} aria-label={`Comments`}>
    {comments.map(n => <div key={n.id}>
      <strong>
        {n.name}
      </strong>
      <p>
        {n.text}
      </p>
      <small>
        {formatDate(n.createdAt)}
      </small>
      {n.uid !== auth.currentUser?.uid && <details>
        <summary>Report comment</summary>
        <ReportForm onAccessError={onAccessError} activityId={activity.id} commentId={n.id} organizationId={organizationId} readOnly={preview || !!viewAsPlayerId} />
      </details>}
      {n.canDelete && <button disabled={busy || !!viewAsPlayerId} onClick={() => void saveComment(async () => {
        await callSocial(`saveSocialComment`, {
          id: activity.id,
          commentId: n.id,
          remove: true,
          organizationId: organizationId,
          viewAsPlayerId: viewAsPlayerId
        });
      })}>
        {`Delete`}
      </button>}
    </div>)}
    {cursor && <button disabled={busy} onClick={() => void loadComments(cursor).catch(handleError)}>
      {`More comments`}
    </button>}
    {!comments.length && <p>
      {`Start the encouragement.`}
    </p>}
    <form onSubmit={r => {
      r.preventDefault();
      if (preview || viewAsPlayerId) {
        setError(`Read-only preview. Comments are available on real activity after sign-in.`);
        return;
      }
      saveComment(async () => {
        pendingCommentId.current ||= crypto.randomUUID();
        await callSocial(`saveSocialComment`, {
          id: activity.id,
          commentId: pendingCommentId.current,
          text: text,
          organizationId: organizationId,
          viewAsPlayerId: viewAsPlayerId
        });
        setText(``);
        pendingCommentId.current = ``;
      });
    }}>
      <label htmlFor={`comment-${activity.id}`}>
        {`Add a comment`}
      </label>
      <textarea id={`comment-${activity.id}`} required={true} maxLength={1000} value={text} onChange={e => {
        pendingCommentId.current = ``;
        setText(e.target.value);
      }} />
      <button className={`social-primary`} disabled={busy || !!viewAsPlayerId || !text.trim()}>
        {`Post comment`}
      </button>
    </form>
    {error && <p role={`alert`}>
      {error}
    </p>}
  </section>;
}
function People({ context, linkedPlayer, organizationId, preview }) {
  let viewAsPlayerId = new URLSearchParams(useLocation().search).get(`viewAsPlayerId`) || void 0;
  let [people, setPeople] = React.useState([]);
  let [cursor, setCursor] = React.useState(null);
  let [search, setSearch] = React.useState(``);
  let [error, setError] = React.useState(``);
  let [busy, setBusy] = React.useState(false);
  let [notice, setNotice] = React.useState(``);
  let mounted = React.useRef(true);
  let loadPeople = React.useCallback(async (e = null) => {
    if (preview) {
      setPeople(sampleActivities.map(e => ({
        playerId: e.playerId + e.id,
        name: e.authorName,
        uid: `sample`,
        mine: false,
        sameTeam: true,
        relationship: `none`
      })));
      return;
    }
    let i = await callSocial(`getSocialPeople`, {
      cursor: e,
      playerId: linkedPlayer,
      organizationId: organizationId,
      viewAsPlayerId: viewAsPlayerId
    });
    if (mounted.current) {
      setPeople(t => e ? [...new Map([...t, ...i.people].map(e => [e.playerId, e])).values()] : i.people);
      setCursor(i.cursor);
    }
  }, [
    preview,
    linkedPlayer,
    organizationId,
    viewAsPlayerId
  ]);
  /* oxlint-disable react/set-state-in-effect -- Preserve deployed state resets before loading a different viewer, audience, or directory. */
  React.useEffect(() => {
    mounted.current = true;
    loadPeople().catch(e => {
      if (mounted.current) {
        setError(e.message);
      }
    });
    return () => {
      mounted.current = false;
    };
  }, [loadPeople]); /* oxlint-enable react/set-state-in-effect */
  let changeConnection = async (e, t) => {
    if (preview || viewAsPlayerId) {
      setNotice(`Read-only preview. Connections are available after sign-in.`);
      return;
    }
    setBusy(true);
    setError(``);
    try {
      await callSocial(`socialConnection`, {
        playerId: e.playerId,
        action: t,
        organizationId: organizationId,
        viewAsPlayerId: viewAsPlayerId
      });
      await loadPeople();
    }
    catch (e) {
      if (mounted.current) {
        setError(e.message);
      }
    }
    finally {
      if (mounted.current) {
        setBusy(false);
      }
    }
  };
  return <section className={`social-people`}>
    <p className={`social-eyebrow`}>
      {`Find your people`}
    </p>
    <h1>
      {`Stronger connections.`}
    </h1>
    <p>
      {`Your teammates, your club, and the friends who keep you going.`}
    </p>
    {context.playerId && <button onClick={() => {
      if (preview) {
        setNotice(`Sample preview — no connection link.`);
        return;
      }
      navigator.clipboard.writeText(`${window.location.origin}/feed?connect=${encodeURIComponent(context.playerId)}`).then(() => setNotice(`Connection link copied. Send it to a friend.`)).catch(() => setError(`Could not copy. Try again.`));
    }}>
      {`Copy my connection link`}
    </button>}
    <label>
      {`Find a person`}
      <input type={`search`} value={search} onChange={e => setSearch(e.target.value)} placeholder={`Search loaded members by name`} />
    </label>
    {error && <p className={`social-error`} role={`alert`}>
      {error}
    </p>}
    {notice && <p role={`status`}>
      {notice}
    </p>}
    {people.filter(e => e.name.toLowerCase().includes(search.toLowerCase())).map(t => <article className={`social-person`} key={t.playerId}>
      <div className={`social-avatar`}>
        {initials(t.name)}
      </div>
      <div>
        <strong>
          {t.name}
        </strong>
        <small>
          {t.mine ? `You` : t.relationship === `accepted` ? `Friends` : t.sameTeam ? `Your teammate` : t.uid ? `PoseTek athlete` : `Not signed up yet`}
        </small>
      </div>
      {!t.mine && t.uid && context.playerId && <div className={`social-person-actions`}>
        {t.relationship === `none` && <button disabled={busy || !!viewAsPlayerId} onClick={() => void changeConnection(t, `request`)}>
          {`Connect`}
        </button>}
        {t.relationship === `received` && <>
          <button disabled={busy || !!viewAsPlayerId} onClick={() => void changeConnection(t, `accept`)}>
            {`Accept`}
          </button>
          <button disabled={busy || !!viewAsPlayerId} onClick={() => void changeConnection(t, `remove`)}>
            {`Decline`}
          </button>
        </>}
        {[`sent`, `accepted`].includes(t.relationship) && <button disabled={busy || !!viewAsPlayerId} onClick={() => void changeConnection(t, `remove`)}>
          {t.relationship === `sent` ? `Cancel request` : `Remove friend`}
        </button>}
        <details>
          <summary aria-label={`More options for ${t.name}`}>
            {`•••`}
          </summary>
          <button disabled={busy || !!viewAsPlayerId} onClick={() => void changeConnection(t, t.relationship === `blocked` ? `unblock` : `block`)}>
            {t.relationship === `blocked` ? `Unblock` : `Block`}
          </button>
        </details>
      </div>}
    </article>)}
    {cursor && <button disabled={busy} onClick={() => void loadPeople(cursor).catch(e => setError(e.message))}>
      {`Load more people`}
    </button>}
    {!people.length && !error && <p>
      {`No people to show yet.`}
    </p>}
  </section>;
}
function SharingSettings({ context, organizationId, preview, onSave }) {
  let viewAsPlayerId = new URLSearchParams(useLocation().search).get(`viewAsPlayerId`) || void 0;
  let [preferences, setPreferences] = React.useState(context.preferences);
  let [busy, setBusy] = React.useState(false);
  let [notice, setNotice] = React.useState(``);
  const withdrawalOnly = context.enabled === false;
  const supportsConsent = typeof context.preferences.shareWorkouts === 'boolean' &&
    (context.sharingRevision === null || typeof context.sharingRevision === 'string');
  return <section className={`social-settings`}>
    <h1>Sharing settings</h1>
    {!context.playerId ? <p>Activity sharing preferences belong to athlete accounts.</p> : !supportsConsent ? <p role="status">
      Workout and video sharing settings are unavailable. Reload this page to check again.
    </p> : <form onSubmit={e => {
      e.preventDefault();
      if (busy || preview || viewAsPlayerId) return;
      if (auth.currentUser?.uid !== context.uid) {
        setNotice('Your account changed. Reload before saving sharing settings.');
        return;
      }
      setBusy(true);
      setNotice('');
      callSocial(`saveSocialPreferences`, {
        shareWorkouts: preferences.shareWorkouts,
        videos: preferences.videos,
        audience: preferences.audience,
        automatic: preferences.automatic,
        expectedSharing: context.preferences,
        expectedSharingRevision: context.sharingRevision,
        expectedUid: context.uid,
        sharingDisclosureVersion: 1,
        organizationId
      }).then(result => {
        if (auth.currentUser?.uid !== context.uid) return;
        if (typeof result?.sharingRevision !== 'string' || !result.sharingRevision) {
          setNotice('Could not confirm your sharing settings. Reload to check them.');
          return;
        }
        setNotice('Sharing settings saved.');
        onSave(preferences, result.sharingRevision);
      }).catch(error => setNotice(error.code === 'functions/aborted'
        ? 'Your sharing settings changed elsewhere. Reload this page to review them before saving.'
        : error.message)).finally(() => setBusy(false));
    }}>
      {withdrawalOnly && <p>Community access is paused. You can still turn off workout or video sharing here.</p>}
      <fieldset disabled={busy || preview || !!viewAsPlayerId}>
        <label className="social-check">
          <input type="checkbox" disabled={withdrawalOnly && !context.preferences.shareWorkouts} checked={preferences.shareWorkouts} onChange={e => {
            const enabled = e.target.checked;
            setPreferences({ ...preferences, shareWorkouts: enabled, videos: enabled && preferences.videos });
          }} />
          Share my workouts and drill results in Community
        </label>
        <p>This includes past and future completed workouts and measured sessions, with drill names, results and rep counts. Organization + friends includes players, coaches and staff in your organization and accepted connections, including those in other organizations.</p>
        <label>
          Audience
          <select disabled={withdrawalOnly} value={preferences.audience} onChange={e => setPreferences({ ...preferences, audience: e.target.value })}>
            {Object.entries(audienceLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        <label className="social-check">
          <input type="checkbox" disabled={withdrawalOnly} checked={preferences.automatic} onChange={e => setPreferences({ ...preferences, automatic: e.target.checked })} />
          Automatically include eligible activity in my feed audience
        </label>
        <p>When automatic sharing is off, use Activity options to share individual workouts after allowing workout sharing. For outdoor activities, your iPhone sharing choice also applies.</p>
        <label className="social-check">
          <input type="checkbox" disabled={!preferences.shareWorkouts || (withdrawalOnly && !context.preferences.videos)} checked={preferences.shareWorkouts && preferences.videos} onChange={e => setPreferences({ ...preferences, videos: e.target.checked })} />
          Share saved rep videos with the same audience
        </label>
        <p>To share a recording, open its Activity options, select Preview video for review, play the recording and select Submit video for review. A PoseTek moderator can watch the recording you submit. Your audience can watch only the version the moderator approves. If you replace it, submit the new recording for review.</p>
        <p>You can withdraw either choice here. Once saved, turning off workout sharing hides those activities from other feed viewers. Turning off video sharing stops new playback links for other viewers. A link already issued can play for up to five minutes.</p>
        <button className="social-primary" disabled={withdrawalOnly &&
          preferences.shareWorkouts === context.preferences.shareWorkouts && preferences.videos === context.preferences.videos}>Save preferences</button>
      </fieldset>
    </form>}
    {notice && <p role={`status`}>
      {notice}
    </p>}
  </section>;
}
const moderationOutcomes = {
  hide: "Activity hidden",
  removeComment: "Comment removed",
  commentDeleted: "Comment permanently deleted",
  dismiss: "Report dismissed",
  suspend: "Social access suspended",
  resume: "Social access resumed",
  restore: "Content restored",
};

function Moderation({ organizationId }) {
  const viewAsPlayerId = new URLSearchParams(useLocation().search).get("viewAsPlayerId") || undefined;
  const [reports, setReports] = React.useState([]);
  const [queue, setQueue] = React.useState("open");
  const [cursor, setCursor] = React.useState(null);
  const [error, setError] = React.useState("");
  const [loaded, setLoaded] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [media, setMedia] = React.useState(null);
  const [watchedToken, setWatchedToken] = React.useState(null);
  const playedSilently = React.useRef(false);
  const videoRef = useReviewVideo(media, setMedia);
  const request = React.useRef(0);
  const videoQueue = queue === "videos";

  function checkSound(event) {
    const video = event.currentTarget;
    if (!video.paused && (video.muted || video.volume === 0)) {
      playedSilently.current = true;
      setWatchedToken(null);
    }
  }

  const showError = React.useCallback(error => {
    if (accessRevoked(error, "review")) {
      setReports([]);
      setCursor(null);
      setLoaded(false);
      setMedia(null);
    }
    setError(error.message);
  }, []);
  const loadReports = React.useCallback(async (after) => {
    const generation = ++request.current;
    try {
      const page = await callSocial("moderateSocialActivity", {
        organizationId, viewAsPlayerId, ...(videoQueue ? { action: "listVideoReviews" } : { resolved: queue === "resolved" }),
        ...(after && { cursor: after }),
      });
      if (generation !== request.current) return;
      const rows = videoQueue ? page.reviews : page.reports;
      if (!Array.isArray(rows)) throw new Error("This moderation queue is unavailable. Refresh to try again.");
      setReports(previous => after ? mergeActivities(previous, rows) : rows);
      setCursor(page.cursor || null);
      setLoaded(true);
    } catch (error) {
      if (generation === request.current) throw error;
    }
  }, [organizationId, viewAsPlayerId, queue, videoQueue]);

  React.useEffect(() => {
    loadReports().catch(showError);
    return () => { request.current += 1; };
  }, [loadReports, showError]);

  async function act(report, action) {
    if (busy || viewAsPlayerId) return;
    const token = media?.id === report.id && media.expiresAt > Date.now() && media.reviewToken;
    const decision = action === "approveVideo" || action === "rejectVideo";
    if (decision && (!token || (action === "approveVideo" && watchedToken !== token))) return;
    const generation = request.current;
    setBusy(true);
    setError("");
    setMedia(null);
    setWatchedToken(null);
    try {
      const result = await callSocial("moderateSocialActivity", {
        ...(videoQueue ? { reviewId: report.id } : { reportId: report.id }), action, organizationId, viewAsPlayerId,
        ...(decision && { reviewToken: token }),
      });
      if (generation !== request.current) return;
      if (action === "media" || action === "previewVideo") {
        if (!result.url || !Number.isFinite(result.expiresAt) || result.expiresAt <= Date.now()) throw new Error("This video is no longer available.");
        if (videoQueue && !result.reviewToken) throw new Error("This preview cannot be used to approve a video.");
        playedSilently.current = false;
        if (!document.hidden) setMedia({ id: report.id, url: result.url, expiresAt: result.expiresAt, reviewToken: result.reviewToken });
      } else {
        if (result.ok !== true) throw new Error("The server did not confirm this moderation action.");
        await loadReports();
      }
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <h1>Social reports</h1>
    <label>Show reports{" "}
      <select value={queue} disabled={busy}
        onChange={event => { setQueue(event.target.value); setLoaded(false); setReports([]); setCursor(null); setMedia(null); setWatchedToken(null); setError(""); }}>
        <option value="open">Open</option><option value="resolved">Resolved</option>
        <option value="videos">Videos awaiting review</option>
      </select>
    </label>
    <button type="button" disabled={busy} onClick={async () => {
      setBusy(true); setError(""); setMedia(null); setWatchedToken(null);
      try { await loadReports(); } catch (error) { showError(error); } finally { setBusy(false); }
    }}>Refresh queue</button>
    {queue === "open" && <p>Address threats of serious harm immediately. Check every page for open reports and the support mailbox for concerns sent to the <Link to="/support">published support address</Link>.</p>}
    {videoQueue && <p>Play the entire recording with sound before approving it. Decline footage with harassment, threats, sexual content, graphic violence or a privacy violation.</p>}
    {error && <p role="alert">{error}</p>}
    {reports.map(report => {
      const reviewerDisabled = busy || !!viewAsPlayerId;
      if (videoQueue) return <article className="social-card" key={report.id}>
        <h2>{report.title}</h2>
        <p>{report.author}</p>
        {report.createdAt > 0 && <p>Submitted <time dateTime={new Date(report.createdAt).toISOString()}>{formatDate(report.createdAt)}</time></p>}
        <button type="button" disabled={reviewerDisabled} onClick={() => act(report, "previewVideo")}>Preview submitted video</button>
        {media?.id === report.id && <>
          <video ref={videoRef} controls playsInline preload="none" onPlaying={checkSound} onVolumeChange={checkSound}
            onEnded={event => {
              const complete = completedVideoReview(event.currentTarget, playedSilently.current);
              setWatchedToken(complete ? media.reviewToken : null);
              setError(complete ? "" : "Open a fresh preview and play the entire recording with sound before approving.");
            }}
            onError={() => { setWatchedToken(null); setError("Playback failed. Open a fresh preview or decline this recording."); }} />
          <button type="button" disabled={reviewerDisabled || watchedToken !== media.reviewToken}
            onClick={() => act(report, "approveVideo")}>Approve video for sharing</button>
          <button type="button" disabled={reviewerDisabled} onClick={() => act(report, "rejectVideo")}>Decline video</button>
        </>}
      </article>;
      const actions = moderationActions(report);
      const takedown = report.commentId ? "removeComment" : "hide";
      return <article className="social-card" key={report.id}>
        <h2>{report.commentId ? "Reported comment" : "Reported activity"}</h2>
        {report.evidence && <>
          <p>{report.evidence.title} · {report.evidence.author}</p>
          {report.evidence.text && <p>{report.evidence.text}</p>}
        </>}
        <p>{report.reason}</p>
        {report.createdAt > 0 && <p>Received <time dateTime={new Date(report.createdAt).toISOString()}>{formatDate(report.createdAt)}</time></p>}
        {!report.resolved && <p>{openReportAge(report.createdAt)}</p>}
        {report.details && <p>{report.details}</p>}
        {report.resolved && <p>{moderationOutcomes[report.resolution] || "Report resolved"}</p>}
        {report.evidence?.hasVideo && <button type="button" disabled={reviewerDisabled}
          onClick={() => act(report, "media")}>Watch reported video</button>}
        {media?.id === report.id && <video ref={videoRef} controls preload="none" />}
        {actions.includes(takedown) && <button type="button" disabled={reviewerDisabled}
          onClick={() => act(report, takedown)}>{report.commentId ? "Remove comment" : "Hide activity"}</button>}
        {actions.includes("dismiss") && <button type="button" disabled={reviewerDisabled}
          onClick={() => act(report, "dismiss")}>Dismiss report</button>}
        {actions.includes("suspend") && <button type="button" disabled={reviewerDisabled}
          onClick={() => {
            if (window.confirm("Suspend this account’s Social access?")) act(report, "suspend");
          }}>Suspend Social access</button>}
        {actions.includes("restore") && <button type="button" disabled={reviewerDisabled}
          onClick={() => act(report, "restore")}>{report.commentId ? "Restore comment" : "Restore activity"}</button>}
        {actions.includes("resume") && <button type="button" disabled={reviewerDisabled}
          onClick={() => act(report, "resume")}>Resume Social access</button>}
      </article>;
    })}
    {!loaded && !error && <p role="status">Loading queue…</p>}
    {loaded && !reports.length && <p>{videoQueue ? "No videos awaiting review on this page." : queue === "resolved" ? "No resolved reports." : "No open reports."}</p>}
    {cursor && <button type="button" disabled={busy} onClick={async () => {
      setBusy(true);
      try { await loadReports(cursor); } catch (error) { showError(error); } finally { setBusy(false); }
    }}>{videoQueue ? "Load more submissions" : "Load more reports"}</button>}
  </section>;
}
function AdminDirectory({ organizationId, selectedPlayer, onSwitch }) {
  let navigate = useNavigate();
  let [directory, setDirectory] = React.useState({
    organizations: [],
    players: []
  });
  let [error, setError] = React.useState(``);
  /* oxlint-disable react/set-state-in-effect -- Preserve deployed state resets before loading a different viewer, audience, or directory. */
  React.useEffect(() => {
    let t = true;
    setDirectory({
      organizations: [],
      players: []
    });
    setError(``);
    callSocial(`getSocialAdminDirectory`, {
      organizationId: organizationId
    }).then(e => {
      if (t) {
        setDirectory(e);
      }
    }).catch(e => {
      if (t) {
        setError(e.message);
      }
    });
    return () => {
      t = false;
    };
  }, [organizationId]); /* oxlint-enable react/set-state-in-effect */
  let switchPlayer = (e, t = ``) => {
    onSwitch();
    navigate(`/feed?` + new URLSearchParams({
      organizationId: e,
      ...t ? {
        viewAsPlayerId: t
      } : {}
    }));
  };
  return <section className={`social-admin-controls`} aria-label={`Admin feed preview`}>
    <Link to={`/admin`}>
      {`← Admin`}
    </Link>
    <div>
      <label>
        {`Organization`}
        <select aria-label={`Organization`} value={organizationId} onChange={e => switchPlayer(e.target.value)}>
          {directory.organizations.map(e => <option value={e.id} key={e.id}>
            {e.name}
          </option>)}
        </select>
      </label>
      <label>
        {`View as athlete`}
        <select aria-label={`View as athlete`} value={selectedPlayer} onChange={t => switchPlayer(organizationId, t.target.value)}>
          <option value={``}>
            {`Administrator view`}
          </option>
          {directory.players.map(e => <option value={e.id} disabled={!e.canPreview} key={e.id}>
            {e.name}
            {e.canPreview ? `` : ` · Signup pending`}
          </option>)}
        </select>
      </label>
    </div>
    {error && <p role={`alert`}>
      {error}
    </p>}
  </section>;
}
export { ActivityCard, SharingSettings, FeedPage as default };
