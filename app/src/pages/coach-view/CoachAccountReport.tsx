import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { auth, db } from "../../lib/firebase";
import { clubCall } from "../../lib/organization-data";
import CoachPageActivity from "../../lib/coach-page-activity/CoachPageActivity";
import { CoachInput } from "./share/CoachInput";
import { TeamResults } from "./share/TeamResults";
import { ReportDialog, SectionCards, useReportNavigation, type ReportNavigation } from "./share/ReportNavigation";
import { sameNoteContent, type CoachNote, type CoachNoteDraft } from "./share/coachNotes";
import type { SharedTeam } from "./share/reportData";
import { selectedReportTeam, teamKey, watchReportTeams, type TeamChoice } from "./coachReportTeams";
import { CoachParentReminders } from "./CoachParentReminders";
import { vacavilleId } from "../coach-reminders/reminders";
import { CoachScheduleLive } from "./CoachScheduleLive";
import "../../styles/pose-portal.css";
import "../insights/insights.scss";
import "./coach-view.scss";
import "./share/team-report.css";
import "./coach-account-report.css";
import "../../../fieldkit/assets/track-notes-fonts.css";
import "./coach-reader-theme.css";
import "./share/report-track-notes.css";
import { CoachOpening, CoachOpeningRule } from "./CoachOpening";

const trackCoachTime = import.meta.env.VITE_COACH_REPORT_ACTIVITY === "1";

type SavedNote = Omit<CoachNote, "player"> & { playerId: string };
type AccountTeam = Omit<SharedTeam, "athletes"> & {
  athletes: (SharedTeam["athletes"][number] & { id: string })[];
};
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
  const familyRemindersAvailable = import.meta.env.PUBLIC_COACH_FAMILY_TEXTING === "enabled" && organizationId === vacavilleId;
  const [result, setResult] = useState<ReportResponse>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const pending = useRef<Omit<SavedNote, "createdAt"> | null>(null);
  const generation = useRef(0);
  const invalidate = useCallback(() => ++generation.current, []);
  const refresh = useCallback(() => {
    ++generation.current;
    setResult(undefined);
    setError("");
    setAttempt((a) => a + 1);
  }, []);
  useEffect(() => {
    const id = ++generation.current;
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
  }, [attempt, organizationId, teamId, uid]);
  const deny = useCallback(() => {
    ++generation.current;
    pending.current = null;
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
          if (next) choose(next);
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
            {(!result?.hasApprovedSnapshot || error) && teamSelect}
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
                <p className="ca-notice">The testing report for {scope.name} is awaiting publication.
                  {organizationId === vacavilleId && " Family reminders will appear in Athlete Follow Up when the roster is published."}</p>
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
              teamChoices={{ names: teamNames, active: teamIndex,
                onSelect: index => choose(choices[index]) }}
              record={() => {}}
              navigation={navigation}
              renderSchedule={schedule}
              renderInput={() => (
                <CoachInput
                  authenticated
                  teamName={scope.name}
                  teams={teamNames}
                  teamIndex={teamIndex}
                  onSelectTeam={(i) => choose(choices[i])}
                  players={result.report.athletes}
                  notes={indexNotes(result.notes, result.report.athletes)}
                  saveNote={saveNote}
                  onClose={navigation.close}
                  firstInput={navigation.firstInput}
                />
              )}
              followUpPlayerIds={result.report.athletes.map(a => a.id)}
              messagingEnabled={familyRemindersAvailable}
              renderFollowUpReminder={familyRemindersAvailable ? (_, audience) => (
                <CoachParentReminders organizationId={organizationId} teamId={teamId}
                  athletes={result.report.athletes} audience={audience} />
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
  const navigation = useReportNavigation(true);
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
  if (team) return <TeamPage key={teamKey(team)} navigation={navigation} uid={uid} choices={choices} scope={team} choose={choose} />;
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
          No team reports are available to this account. Ask your club administrator to check your access.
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
