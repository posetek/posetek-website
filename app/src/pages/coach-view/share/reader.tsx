import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { TeamResults } from "./TeamResults";
import { useReportNavigation } from "./ReportNavigation";
import { rosterName, staffRosterIndex, type SharedTeam } from "./reportData";
import { clickedAction, createUsage } from "./usage";
import { SnapshotSchedule } from "./CoachSchedule";
import { ScheduleChangeRequest } from "./ScheduleChangeRequest";
import { CoachInput } from "./CoachInput";
import { connectStaffBridge, type StaffBridge } from "./staffBridge";
import { coachDemo, coachNotesEnabled, createCoachNotes, createDemoNotes, localCoachNotes, sameNoteContent, type CoachNote, type CoachNoteDraft } from "./coachNotes";
import "./reader.css";
import "../coach-view.scss";
import "./team-report.css";
import "../coach-reader-theme.css";
import "../coach-example.css";
import "./report-track-notes.css";
import { CoachOpening, developCoachHeading } from "../CoachOpening";
import { registerReaderFonts } from "./readerFonts";


type NotesClient = Awaited<ReturnType<typeof createCoachNotes>>;

function TeamInput({ team, teamIndex, teams, onSelectTeam, client, onClose, firstInput }: {
  team: SharedTeam; teamIndex: number; teams: string[]; onSelectTeam: (index: number) => void; client: NotesClient; onClose: () => void; firstInput: boolean;
}) {
  const [notes, setNotes] = useState<CoachNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const pending = useRef<CoachNote | null>(null);
  const [notesTeam, setNotesTeam] = useState(teamIndex);
  if (notesTeam !== teamIndex) {
    setNotesTeam(teamIndex);
    setNotes([]);
    setLoading(true);
    setLoadError("");
  }
  useEffect(() => {
    pending.current = null;
    let active = true;
    client.list(teamIndex).then(saved => {
      if (active) setNotes(saved.filter(note => note.player >= 0 && note.player < team.athletes.length));
    }).catch(() => {
      if (active) setLoadError(coachDemo ? "Allow local storage in this browser to use demo notes." : localCoachNotes ? "This browser couldn’t open your offline notes. Allow local storage or use the live preview." : "Couldn’t load saved input. Close and reopen Coaches input to try again.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [client, teamIndex, team]);

  async function saveNote(input: CoachNoteDraft) {
    let note = pending.current;
    if (!note || note.player !== input.player || !sameNoteContent(note, input)) {
      note = { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      pending.current = note;
    }
    await client.save(teamIndex, note);
    const saved = note;
    if (pending.current !== saved) return;
    setNotes(previous => [saved, ...previous.filter(item => item.id !== saved.id)]);
    pending.current = null;
  }
  return <CoachInput teamName={rosterName(team)} teams={teams} teamIndex={teamIndex} onSelectTeam={onSelectTeam} players={team.athletes}
    notes={notes} loading={loading} loadError={loadError} saveNote={saveNote} onClose={onClose} firstInput={firstInput}/>;
}

function TeamView({ teams, record, client, resultsLayout, staffTeamIndex, staffBridge }: { staffTeamIndex: number; staffBridge?: StaffBridge; teams: SharedTeam[]; resultsLayout: boolean; client: NotesClient | null; record: Awaited<ReturnType<typeof createUsage>> }) {
  const [active, setActive] = useState(0);
  const staffHandsetRoster = active === staffTeamIndex;
  const navigation = useReportNavigation(Boolean(client));
  function selectTeam(i: number) {
    if (i !== active) record("team", i);
    setActive(i);
  }
  const brand = <strong className="portal-brand"><span aria-hidden="true" className="portal-brand-mark">P</span> POSETEK</strong>;
  return <div className="track-notes tn-coach-reader pt-pose portal-body pt-insights is-coach-workspace cv-page cr-page"
    onClickCapture={e => {
      if (!(e.target instanceof Element)) return;
      const action = clickedAction(e.target);
      if (action) record(action, active);
    }}
    onChangeCapture={e => {
      if (e.target instanceof HTMLSelectElement && e.target.closest(".cv-test-select")) {
        const roster = e.target.closest<HTMLElement>("[data-results-team]");
        record("standings-test", roster ? Number(roster.dataset.resultsTeam) : active);
      }
    }}>
    <header className="portal-header">
      <div className="cv-header-inner">
        {coachDemo ? <div className="cv-demo-brand">{brand}<span>Coach demo · Sample data</span></div> : brand}
      </div>
    </header>
    <TeamResults teams={teams} active={active} onSelectTeam={selectTeam} record={record}
      messagingEnabled={staffHandsetRoster} staffHandsetRoster={staffHandsetRoster} staffBridge={staffHandsetRoster ? staffBridge : undefined} navigation={navigation} legacyResults={!resultsLayout}
      renderSchedule={() => <><SnapshotSchedule team={teams[active]}/>{coachDemo
        ? <ScheduleChangeRequest key={active}/>
        : <p className="cr-schedule-notice">To request a change, open Schedule in your signed-in coach report.</p>}</>}
      renderInput={client ? () => <TeamInput team={teams[active]} teamIndex={active} teams={teams.map(rosterName)}
        onSelectTeam={selectTeam} client={client} onClose={navigation.close} firstInput={navigation.firstInput}/> : undefined}/>
  </div>;
}

type ReportBundle = (SharedTeam | { layout?: string; teams: SharedTeam[] }) & { staffHandsetTeam?: unknown };

function showView(data: ReportBundle, client: NotesClient | null, record: Awaited<ReturnType<typeof createUsage>>) {
  const teams = "teams" in data ? data.teams : [data];
  if (!teams.length) throw new Error("Report unavailable");
  const resultsLayout = data.layout === "roster-results" || (Boolean(client) && teams.length === 1);
  const localStaffReport = localCoachNotes && !coachDemo && resultsLayout &&
    document.getElementById("offline-report")?.hasAttribute("data-staff-handset-roster");
  const staffTeamIndex = localStaffReport ? staffRosterIndex(teams, data.staffHandsetTeam) : -1;
  createRoot(document.getElementById("root")!).render(<CoachOpening><TeamView client={client} record={record} teams={teams}
    resultsLayout={resultsLayout} staffTeamIndex={staffTeamIndex} staffBridge={staffTeamIndex >= 0 ? connectStaffBridge() : undefined}/></CoachOpening>);
}

async function openView() {
  if (coachDemo) {
    const { snapshot, version } = JSON.parse(document.getElementById("coach-demo-data")!.textContent!);
    showView(snapshot, await createDemoNotes(version), () => {});
    return;
  }
  const embedded: { key: string; snapshot: string } | null = localCoachNotes
    ? JSON.parse(document.getElementById("offline-report")?.textContent || "null") : null;
  if (localCoachNotes && !embedded) throw new Error("Open the offline review file");
  const keyText = embedded?.key ?? location.hash.slice(1);
  if (!/^[A-Za-z0-9_-]{43}$/.test(keyText)) throw new Error("Invalid link");
  const keyBytes = Uint8Array.from(atob(keyText.replace(/-/g, '+').replace(/_/g, '/') + '='), ch => ch.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  let ciphertext: Uint8Array<ArrayBuffer>;
  if (embedded) {
    ciphertext = Uint8Array.from(atob(embedded.snapshot), ch => ch.charCodeAt(0));
  } else {
    const response = await fetch("./view.bin", {credentials:"omit", cache:"no-store", redirect:"error"});
    if (!response.ok) throw new Error("Data unavailable");
    ciphertext = new Uint8Array(await response.arrayBuffer());
  }
  const plain = await crypto.subtle.decrypt({name:"AES-GCM", iv:ciphertext.subarray(0,12)}, key, ciphertext.subarray(12));
  const data: ReportBundle = JSON.parse(new TextDecoder().decode(plain));
  const client = coachNotesEnabled ? await createCoachNotes(keyText) : null;
  const record = await createUsage(keyText).catch(() => () => {});
  const recordOpen = () => {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", recordOpen);
    record("open", 0);
  };
  document.addEventListener("visibilitychange", recordOpen);
  recordOpen();
  showView(data, client, record);
}
registerReaderFonts();
openView().catch(() => {
  const rule = document.querySelector<HTMLElement>(".locked .tn-coach-rule");
  if (rule) developCoachHeading(rule);
  document.getElementById("status")!.textContent = coachDemo ? "The coach demo couldn’t open. Reload the page to try again." : "Open the complete private link shared with you to view your team.";
});
