import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { auth, db } from "../../lib/firebase";
import { clubCall } from "../../lib/organization-data";
import CoachPageActivity from "../../lib/coach-page-activity/CoachPageActivity";
import { CoachInput } from "./share/CoachInput";
import { TeamResults } from "./share/TeamResults";
import { ReportDialog, SectionCards, useReportNavigation, type ReportNavigation } from "./share/ReportNavigation";
import { sameNoteContent, type CoachNote, type CoachNoteDraft } from "./share/coachNotes";
import { selectedReportTeam, teamKey, watchReportTeams, type TeamChoice } from "./coachReportTeams";
import { CoachParentReminders } from "./CoachParentReminders";
import { useReminderAccess } from "./useReminderAccess";
import { reminderOrganizations } from "../coach-reminders/reminders";
import { CoachScheduleLive } from "./CoachScheduleLive";
import { CoachFollowUpLive } from "./CoachFollowUpLive";
import type { AccountTeam } from "./coachFollowUpData";
import "../../styles/pose-portal.css";
import "../insights/insights.scss";
import "./coach-view.scss";
import "./share/team-report.css";
import "./coach-account-report.css";
import "../../../fieldkit/assets/track-notes-fonts.css";
import "./coach-reader-theme.css";
import "./share/report-track-notes.css";
import { myPlayersPath } from "./coachProfileList";
import { CoachOpening, CoachOpeningRule } from "./CoachOpening";

const trackCoachTime = import.meta.env.VITE_COACH_REPORT_ACTIVITY === "1";

type SavedNote = Omit<CoachNote, "player"> & { playerId: string };
type ReportResponse = { report: AccountTeam; notes: SavedNote[]; hasApprovedSnapshot: boolean };

function indexNotes(notes: SavedNote[], roster: { id: string }[]): CoachNote[] {
  const indices = new Map(roster.map((a, index) => [a.id, index]));
  return notes.flatMap(({ playerId, ...note }) => {
    const player = indices.get(playerId);
    return player === undefined ? [] : [{ ...note, player }];
  });
}

function TeamPage({
  scope,
  choices,
  choose,
  uid,
  navigation,
}: {
  navigation: ReportNavigation;
  scope: TeamChoice;
  choices: TeamChoice[];
  choose: (team: TeamChoice) => void;
  uid: string;
}) {
  const { organizationId, id: teamId } = scope;
  const familyRemindersAvailable = import.meta.env.PUBLIC_COACH_FAMILY_TEXTING === "enabled" && reminderOrganizations.has(organizationId);
  const scopeKey = teamKey(scope);
  const [loadedScope, setLoadedScope] = useState(scopeKey);
  const [result, setResult] = useState<ReportResponse>();
  const reminderAccess = useReminderAccess(organizationId, teamId, familyRemindersAvailable &&
    !!result?.hasApprovedSnapshot && (navigation.section === "activity" || navigation.section === "results"));
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const pending = useRef<Omit<SavedNote, "createdAt"> | null>(null);
  const generation = useRef(0);
  const switchId = useRef(0);
  const prepared = useRef<{ key: string; result: ReportResponse } | null>(null);
  const [teamStatus, setTeamStatus] = useState("");
  // Replace the data and its route in the same render. Browser Back and direct
  // entry have no prepared response and follow the regular authorization check.
  if (loadedScope !== scopeKey) {
    setLoadedScope(scopeKey);
    setResult(prepared.current?.key === scopeKey ? prepared.current.result : undefined);
    setError("");
    setTeamStatus("");
  }
  const invalidate = useCallback(() => ++generation.current, []);
  const refresh = useCallback(() => {
    ++generation.current;
    prepared.current = null;
    setTeamStatus("");
    setResult(undefined);
    setError("");
    setAttempt((a) => a + 1);
  }, []);
  useEffect(() => { pending.current = null; }, [scopeKey]);
  useEffect(() => {
    const id = ++generation.current;
    if (prepared.current?.key === scopeKey) {
      prepared.current = null;
      return;
    }
    let open = true;
    const current = () => open && id === generation.current && auth.currentUser?.uid === uid;
    clubCall<ReportResponse>("getCoachTeamReport", { organizationId, teamId })
      .then((value) => {
        if (current()) setResult(value);
      })
      .catch(() => {
        if (current()) setError("Couldn’t open this team. Refresh to check your current access.");
      });
    return () => {
      open = false;
    };
  }, [attempt, organizationId, teamId, scopeKey, uid]);
  const deny = useCallback(() => {
    ++generation.current;
    pending.current = null;
    prepared.current = null;
    setResult(undefined);
    setError("This team is unavailable to your coach account.");
  }, []);
  useEffect(() => {
    const member = db.collection("organizations").doc(organizationId).collection("members").doc(uid);
    const unsubscribe = member.onSnapshot((snap) => {
      if (snap.metadata.fromCache) return;
      const data = snap.data();
      if (
        data?.userUID !== uid ||
        data?.status !== "active" ||
        data?.role !== "coach" ||
        !Array.isArray(data.teamIds) ||
        !data.teamIds.includes(teamId)
      )
        deny();
    }, deny);
    function visible() {
      if (document.visibilityState === "visible") refresh();
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) refresh();
    }
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", restored);
    return () => {
      invalidate();
      unsubscribe();
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pageshow", restored);
    };
  }, [organizationId, teamId, uid, refresh, invalidate, deny]);

  async function openTeam(next: TeamChoice) {
    const request = ++switchId.current;
    const session = generation.current;
    const current = () => request === switchId.current && session === generation.current && auth.currentUser?.uid === uid;
    if (teamKey(next) === scopeKey) {
      setTeamStatus("");
      return;
    }
    setTeamStatus(`Opening ${next.name}…`);
    try {
      const nextReport = await clubCall<ReportResponse>("getCoachTeamReport", {
        organizationId: next.organizationId, teamId: next.id,
      });
      if (!current()) return;
      prepared.current = { key: teamKey(next), result: nextReport };
      choose(next);
    } catch {
      if (current()) setTeamStatus(`Couldn’t open ${next.name}. Select the team to try again.`);
    }
  }
  async function saveNote({ player, ...content }: CoachNoteDraft) {
    const playerId = result?.report.athletes[player]?.id;
    if (!playerId || auth.currentUser?.uid !== uid) throw new Error("Team access changed.");
    let command = pending.current;
    if (
      !command ||
      command.playerId !== playerId ||
      !sameNoteContent(command, content)
    ) {
      command = { id: crypto.randomUUID(), playerId, ...content };
      pending.current = command;
    }
    const session = generation.current;
    const saved = await clubCall<SavedNote>("saveCoachTeamNote", { organizationId, teamId, ...command });
    if (session !== generation.current || auth.currentUser?.uid !== uid)
      throw new Error("Team access changed.");
    if (saved.id !== command.id || saved.playerId !== playerId || !sameNoteContent(saved, content))
      throw new Error("Couldn’t confirm this coaching note. Reopen Coaches Input to check it.");
    setResult(
      (current) =>
        current && { ...current, notes: [saved, ...current.notes.filter((n) => n.id !== saved.id)] },
    );
    pending.current = null;
  }
  const schedule = () => <CoachScheduleLive organizationId={organizationId} teamId={teamId} uid={uid} onDenied={deny}/>;
  const teamNames = choices.map((c) =>
    choices.some((t) => t.organizationId !== c.organizationId && t.name === c.name) ? c.club + " · " + c.name : c.name,
  );
  const teamIndex = choices.findIndex(c => c.id === teamId && c.organizationId === organizationId);
  const teamSelect = choices.length > 1 && (
    <label className="ca-team-select">
      Team
      <select
        value={teamKey(scope)}
        onChange={(e) => {
          const next = choices.find((t) => teamKey(t) === e.target.value);
          if (next) void openTeam(next);
        }}
      >
        {choices.map((t, i) => (
          <option key={teamKey(t)} value={teamKey(t)}>
            {teamNames[i]}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <header className="portal-header">
        <div className="cv-header-inner">
          <Link className="portal-brand" to="/insights">
            <span className="portal-brand-mark">P</span> POSETEK
          </Link>
          <div className="cv-header-actions">
            {(!result?.hasApprovedSnapshot || error) && <>{teamSelect}{teamStatus && <span role="status">{teamStatus}</span>}</>}
          </div>
        </div>
      </header>
      {error ? (
        <main className="ca-state">
          <h1><CoachOpeningRule />Coach report</h1>
          <p role="alert">{error}</p>
          <button onClick={refresh}>Refresh</button> <Link to="/coach-report">My teams</Link>
        </main>
      ) : !result ? (
        <main className="ca-state" role="status">
          Loading team report…
        </main>
      ) : (
        <>
          {!result.hasApprovedSnapshot && (
            <main ref={navigation.reportRef} className="insights-shell cr-report">
              <div inert={navigation.section === "schedule"}>
                <header className="cr-heading"><div><p>{scope.club}</p><h1>{scope.name}</h1></div></header>
                <p className="ca-notice">The testing report for {scope.name} is awaiting publication.{" "}
                  <Link to={myPlayersPath(organizationId, teamId)}>My players</Link>
                  {familyRemindersAvailable && " Family reminders will appear in Athlete Follow Up when the roster is published."}</p>
                <SectionCards only={["schedule"]} canAddNotes={false} tested={0} players={0} open={navigation.open}/>
              </div>
              {navigation.section === "schedule" &&
                <ReportDialog section="schedule" close={navigation.close} teamPicker={teamSelect}>{schedule()}</ReportDialog>}
            </main>
          )}
          {result.hasApprovedSnapshot && (
            <TeamResults
              teams={[result.report]}
              active={0}
              onSelectTeam={() => {}}
              teamIdentity={scopeKey}
              teamChoices={{ names: teamNames, active: teamIndex,
                status: teamStatus, onSelect: index => void openTeam(choices[index]) }}
              record={() => {}}
              navigation={navigation}
              renderSchedule={schedule}
              liveFollowUp={scope.liveFollowUp === true ? <CoachFollowUpLive uid={uid} organizationId={organizationId}
                teamId={teamId} team={result.report} onDenied={deny} reminderAccess={familyRemindersAvailable ? reminderAccess : undefined}/> : undefined}
              renderInput={() => (
                <CoachInput
                  authenticated
                  teamName={scope.name}
                  teams={teamNames}
                  teamIndex={teamIndex}
                  teamStatus={teamStatus}
                  teamIdentity={scopeKey}
                  onSelectTeam={(i) => void openTeam(choices[i])}
                  players={result.report.athletes}
                  notes={indexNotes(result.notes, result.report.athletes)}
                  saveNote={saveNote}
                  onClose={navigation.close}
                />
              )}
              followUpPlayerIds={result.report.athletes.map(a => a.id)}
              messagingEnabled={familyRemindersAvailable}
              messageRestriction={familyRemindersAvailable ? reminderAccess.restriction : undefined}
              renderFollowUpReminder={familyRemindersAvailable ? (_, audience) => (
                <CoachParentReminders organizationId={organizationId} teamId={teamId}
                  athletes={result.report.athletes} audience={audience} access={reminderAccess} />
              ) : undefined}
            />
          )}
          {trackCoachTime && <CoachPageActivity uid={uid} organizationId={organizationId} teamId={teamId} />}
          <footer className="ca-footer">
            <Link to={`/insights?${new URLSearchParams({ orgId: organizationId, teamId })}`}>
              Team Insights
            </Link>
            <button
              onClick={() => {
                void auth.signOut().catch(() => setError("Sign-out failed. Try again."));
              }}
            >
              Sign out
            </button>
          </footer>
        </>
      )}
    </>
  );
}

function AssignedTeams({
  uid,
  orgId,
  teamId,
  choose,
}: {
  uid: string;
  orgId: string;
  teamId: string;
  choose: (team: TeamChoice) => void;
}) {
  const navigation = useReportNavigation();
  const [choices, setChoices] = useState<TeamChoice[]>();
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => watchReportTeams(uid, orgId,
    () => { setChoices(undefined); setError(false); },
    (teams, confirmed) => { setChoices(teams); setComplete(confirmed); setError(false); },
    () => { setChoices(undefined); setError(true); },
  ), [orgId, uid, attempt]);
  if (error)
    return (
      <main className="ca-state">
        <h1><CoachOpeningRule />My teams</h1>
        <p role="alert">Couldn’t load your assigned teams.</p>
        <button
          onClick={() => {
            setError(false);
            retry((n) => n + 1);
          }}
        >
          Try again
        </button>
      </main>
    );
  if (!choices)
    return (
      <main className="ca-state" role="status">
        Checking your team access…
      </main>
    );
  const team = selectedReportTeam(choices, orgId, teamId, complete);
  if (team) return <TeamPage navigation={navigation} uid={uid} choices={choices} scope={team} choose={choose} />;
  const [club] = choices;
  const singleClub = complete && !teamId && club && choices.every(choice => choice.organizationId === club.organizationId);
  return (
    <main className="ca-state">
      <h1><CoachOpeningRule />My teams</h1>
      {teamId && <p role="status">The requested team is unavailable to this account.</p>}
      {choices.length ? (
        <>
          <p>Choose a team to open its report.</p>
          <div className="ca-teams">
            {choices.map((t) => (
              <button key={teamKey(t)} onClick={() => choose(t)}>
                <strong>{t.name}</strong>
                <span>{t.club}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p>
          No team reports are available. You can still check your assigned roster in{" "}
          <Link to={myPlayersPath(orgId || undefined, teamId || undefined)}>My players</Link>.
        </p>
      )}
      <button onClick={() => retry(n => n + 1)}>Refresh my teams</button>
      {trackCoachTime && singleClub && <CoachPageActivity uid={uid} organizationId={club.organizationId} teamId={null} />}
      <Link to="/insights">Team Insights</Link>
    </main>
  );
}

export default function CoachAccountReport() {
  const [uid, setUid] = useState<string | null>();
  const [params, setParams] = useSearchParams();
  const orgId = params.get("orgId") || "",
    teamId = params.get("teamId") || "";
  useEffect(() => {
    document.title = "Coach report | PoseTek";
    return auth.onAuthStateChanged((user) => setUid(user?.uid ?? null));
  }, []);
  const choose = (t: TeamChoice) => setParams({ orgId: t.organizationId, teamId: t.id });
  return (
    <div
      data-clarity-mask="true"
      className="track-notes tn-coach-reader pt-pose portal-body pt-insights is-coach-workspace cv-page cr-page ca-report"
    >
      <CoachOpening>
        {uid === undefined ? (
          <main className="ca-state" role="status">
            Checking account…
          </main>
        ) : uid === null ? (
          <main className="ca-state">
            <h1><CoachOpeningRule />Coach report</h1>
            <p>Sign in with your assigned coach account to open your teams.</p>
            <a
              className="cv-input-trigger ca-signin"
              href={`/kickai.html?${new URLSearchParams({ returnTo: "/coach-report" + (params.size ? "?" + params : "") })}`}
            >
              Sign in
            </a>
          </main>
        ) : (
          <AssignedTeams key={uid + "/" + orgId} uid={uid} orgId={orgId} teamId={teamId} choose={choose} />
        )}
      </CoachOpening>
    </div>
  );
}
