import { CoachOpeningRule } from "../CoachOpening";
import { openReportDialog } from "./reportDialog";
import { TeamTabs } from "./TeamTabs";
import { ReportChevron } from "./ReportChevron";
import { ordinal } from "../CoachStandings";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { categories, coachDemo, localCoachNotes, type Category, type CoachNote, type CoachNoteDraft } from "./coachNotes";
import { positionLabel } from "../../athlete-portal/player/stats/stats-format";
import { hasScore, type SharedAthlete } from "./reportData";
import { trainingFocusOptions, type TrainingOption } from "./trainingFocus";
import "./coach-input.css";

interface CoachInputProps {
  teamName: string;
  teams?: string[];
  teamIndex?: number;
  teamStatus?: string;
  teamIdentity?: string;
  onSelectTeam?: (index: number) => void;
  players: SharedAthlete[];
  notes: CoachNote[];
  saveNote: (input: CoachNoteDraft) => Promise<void>;
  onClose: () => void;
  loadError?: string;
  loading?: boolean;
  authenticated?: boolean;
  firstInput?: boolean;
}

const suggestedLetters = ["A", "B"] as const;
type Choice = typeof suggestedLetters[number] | "C";

function FocusChoice({ option, letter, selected, busy, choose }: {
  option?: TrainingOption; letter: Choice; selected: boolean; busy: boolean; choose: () => void;
}) {
  const id = `coach-focus-${letter}`;
  const score = option?.score;
  const [chosenHere, setChosenHere] = useState(false);
  return <button type="button" disabled={busy} aria-pressed={selected} data-ink-choice={chosenHere || undefined}
    onClick={() => {
      if (!selected) setChosenHere(true);
      choose();
    }}
    aria-controls={letter === "C" ? "coach-input-manual-presets" : undefined}
    aria-expanded={letter === "C" ? selected : undefined}
    aria-labelledby={id + "-letter " + id + "-title"} aria-describedby={id + "-direction" + (option ? " " + id + "-evidence" : "")}>
    <span className="coach-input__choice-heading">
      <span className="coach-input__letter" id={id + "-letter"}>{letter}</span>
      <strong id={id + "-title"}>{option?.focus ?? "Custom focus"}</strong>
      {selected && <svg className="coach-input__check" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"
        fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 8 3 3 7-7"/></svg>}
    </span>
    <span className="coach-input__direction" id={id + "-direction"}>{option?.direction ?? "Choose a category for your own focus."}</span>
    {option && <span className="coach-input__evidence" id={id + "-evidence"}>
      {score ? <>
        <span className="coach-input__measurement"><span>{score.test}</span> <b>{score.result}</b></span>
        <span className="coach-input__comparison">{score.estimated && "Estimated scale · "}{score.rank == null ? "Unranked" : `${ordinal(score.rank)} team percentile`}</span>
      </> : option.detail}
    </span>}
  </button>;
}

export function CoachInput({
  teamName, teams, teamIndex = 0, teamStatus, teamIdentity, onSelectTeam, players, notes, saveNote, onClose, loadError, loading, authenticated, firstInput = true,
}: CoachInputProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const roster = useRef<HTMLDivElement>(null);
  const focusHeading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  const [player, setPlayer] = useState<number | null>(null);
  const [choice, setChoice] = useState<Choice | "saved" | null>(null);
  const [customCategory, setCustomCategory] = useState<Category | null>(null);
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  const [pendingExit, setPendingExit] = useState<"results" | "roster" | null>(null);
  // Team tabs are available from the roster. Discard any team-local editor state
  // on an external navigation as well, before it could label a different player.
  const [editorTeam, setEditorTeam] = useState(teamIdentity ?? teamIndex);
  if (editorTeam !== (teamIdentity ?? teamIndex)) {
    setEditorTeam(teamIdentity ?? teamIndex);
    setPlayer(null);
    setChoice(null);
    setCustomCategory(null);
    setDetail("");
    setMessage("");
    setSaveError("");
    setPendingExit(null);
  }
  const teamOptions = teams && teams.length > 1 && onSelectTeam ? teams : [];
  const activeTeamTab = teamOptions.length === 2 ? `cr-input-players-tab-${teamIndex}` : undefined;
  const activeTeamName = teams?.[teamIndex] || teamName;

  const latest = new Map<number, CoachNote>();
  for (const note of notes) {
    const previous = latest.get(note.player);
    if (!previous || Date.parse(note.createdAt) > Date.parse(previous.createdAt)) latest.set(note.player, note);
  }
  const saved = player === null ? undefined : latest.get(player);
  const athlete = player === null ? undefined : players[player];
  const role = positionLabel(athlete?.position);
  const suggestions = athlete ? trainingFocusOptions(athlete) : [];
  const suggestion = choice === "A" || choice === "B" ? suggestions[suggestedLetters.indexOf(choice)] : undefined;
  const focus = choice === "saved" ? saved?.focus : suggestion?.focus;
  const category = choice === "saved" ? saved?.category : suggestion?.category ?? (choice === "C" ? customCategory : null);
  const dirty = category !== (saved?.category ?? null) || focus !== saved?.focus || detail.trim() !== (saved?.detail ?? "").trim();

  function choosePlayer(index: number) {
    const previous = latest.get(index);
    const match = previous?.focus ? trainingFocusOptions(players[index]).findIndex(option =>
      option.category === previous.category && option.focus === previous.focus) : -1;
    setPlayer(index);
    setChoice(previous ? (suggestedLetters[match] ?? (previous.focus ? "saved" : "C")) : null);
    setCustomCategory(match < 0 ? previous?.category ?? null : null);
    setDetail(previous?.detail ?? "");
    setMessage("");
    setSaveError("");
  }

  function chooseFocus(next: Choice) {
    setChoice(next);
    setSaveError("");
  }

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const priorFocus = document.activeElement;
    const closeDialog = openReportDialog(element);
    heading.current?.focus({ preventScroll: true });
    return () => {
      closeDialog();
      if (priorFocus instanceof HTMLElement && priorFocus.isConnected) priorFocus.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (player !== null) focusHeading.current?.focus({ preventScroll: true });
  }, [player]);

  useEffect(() => {
    if (pendingExit) keepEditing.current?.focus();
  }, [pendingExit]);

  function returnToRoster() {
    setPlayer(null);
    setChoice(null);
    setCustomCategory(null);
    setDetail("");
    setSaveError("");
    requestAnimationFrame(() => {
      roster.current?.querySelector<HTMLButtonElement>(`[data-player="${player}"]`)?.focus();
    });
  }

  function leave(destination: "results" | "roster") {
    setPendingExit(null);
    if (destination === "results") onClose();
    else returnToRoster();
  }

  function requestExit(destination: "results" | "roster") {
    if (saving.current) return;
    if (dirty && (saved || detail.trim())) setPendingExit(destination);
    else leave(destination);
  }

  function resumeDraft() {
    setPendingExit(null);
    requestAnimationFrame(() => field.current?.focus());
  }

  function navigateRoster(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const index = Number(event.target.dataset.player);
    const next = { ArrowDown: Math.min(index + 1, players.length - 1), ArrowUp: Math.max(index - 1, 0), Home: 0, End: players.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    roster.current?.querySelector<HTMLButtonElement>(`[data-player="${next}"]`)?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (player === null || !category || !dirty || !detail.trim() || saving.current || loading || loadError) return;
    saving.current = true;
    setBusy(true);
    setSaveError("");
    try {
      await saveNote({ player, category, detail: detail.trim(), ...(focus && { focus }) });
      setMessage(`Input saved for ${players[player].name}.`);
      returnToRoster();
    } catch {
      setSaveError("Your note couldn’t be saved. Try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <dialog className="coach-input" ref={dialog} aria-labelledby="coach-input-title"
    onCancel={event => { event.preventDefault(); if (pendingExit) resumeDraft(); else requestExit("results"); }}>
    <header className="coach-input__header">
      {coachDemo && <p className="coach-input__sample">Coach demo · Sample data</p>}
      <h2 id="coach-input-title" ref={heading} tabIndex={-1} aria-describedby={player === null ? activeTeamTab : undefined}><CoachOpeningRule />Coaches Input</h2>
      {coachDemo && <p className="coach-input__local-note">Notes stay in this browser.</p>}
      {!pendingExit && <button className="coach-input__close" aria-label="Close Coaches Input" type="button"
        onClick={() => requestExit("results")} disabled={busy}>
        Close
      </button>}
    </header>
    <div className="coach-input__body">
      {pendingExit ? <section className="coach-input__discard" aria-labelledby="coach-discard-title">
        <h3 id="coach-discard-title">Discard this note?</h3>
        <p>Your note for {athlete?.name} hasn’t been saved.</p>
        <button type="button" className="coach-input__primary" ref={keepEditing} onClick={resumeDraft}>Keep editing</button>
        <button type="button" className="coach-input__secondary" onClick={() => leave(pendingExit)}>Discard note</button>
      </section> : <>
        {loadError && <p className="coach-input__error" role="alert">{loadError}</p>}
        {player === null ? <>
          {teamOptions.length > 0 && <TeamTabs names={teamOptions} active={teamIndex} status={teamStatus} onSelect={i => onSelectTeam?.(i)}
            label="Choose input team" controls="cr-input-players"/>}
          <div className="coach-input__section-heading">
            <h3>Choose a player</h3><span>{players.length} {players.length === 1 ? "player" : "players"}</span>
          </div>
          {players.length ? <div id="cr-input-players" className="coach-input__roster" ref={roster}
            role={activeTeamTab ? "tabpanel" : "group"} aria-labelledby={activeTeamTab}
            aria-label={activeTeamTab ? undefined : `${activeTeamName} roster`} onKeyDown={navigateRoster}>
            {players.map(({ name }, index) => <button key={index} type="button" className="coach-input__player" data-player={index}
              disabled={loading} onClick={() => choosePlayer(index)}>
              <span>{name}</span>
              {!loading && !loadError && (latest.has(index) ?
                <span className="coach-input__row-status">Up to date</span> :
                <span className="coach-input__row-status"><b aria-hidden="true">!</b> Needs input</span>)}
              <ReportChevron/>
            </button>)}
          </div> : <p id="cr-input-players" className="coach-input__empty" role={activeTeamTab ? "tabpanel" : undefined}
            aria-labelledby={activeTeamTab}>No players on this roster yet.</p>}
          <div role="status" className="coach-input__status">{message || (loading ? "Loading saved notes…" : "")}</div>
          {notes.length > 0 && <details className="coach-input__history">
            <summary>Saved notes <span>({notes.length})</span></summary>
            <ul>{notes.map(note => <li key={note.id}>
              <strong>{players[note.player]?.name}</strong><span>{note.category}{note.focus && ` · ${note.focus}`}</span>
              <p>{note.detail}</p>
            </li>)}</ul>
          </details>}
          <button className="coach-input__secondary coach-input__exit" type="button" onClick={() => requestExit("results")}>
            {!firstInput && <ReportChevron direction="back"/>}{firstInput ? "View team results" : "Back to report"}{firstInput && <ReportChevron/>}
          </button>
        </> : <form id="coach-input-form" onSubmit={submit}>
          <div className="coach-input__selected">
            <div><strong>{athlete?.name}</strong>{role && <span className="coach-input__position">{role}</span>}</div>
            <button className="coach-input__change" onClick={() => requestExit("roster")} disabled={busy} type="button">Change player</button>
          </div>
          <h3 className="coach-input__question" id="coach-input-focus" tabIndex={-1} ref={focusHeading}>Choose a training focus</h3>
          {athlete && !athlete.report?.metrics.some(hasScore) &&
            <p className="coach-input__baseline">No test scores available.</p>}
          <div className="coach-input__suggestions" role="group" aria-labelledby="coach-input-focus">
            {suggestedLetters.map((letter, index) => <FocusChoice key={letter} letter={letter} option={suggestions[index]}
              selected={choice === letter} busy={busy} choose={() => chooseFocus(letter)}/>)}
            <FocusChoice letter="C" selected={choice === "C"} busy={busy} choose={() => chooseFocus("C")}/>
          </div>
          <div className="coach-input__presets" id="coach-input-manual-presets" hidden={choice !== "C"} role="group" aria-label="Custom focus category">
            {categories.map(option => <button key={option} type="button" aria-pressed={customCategory === option} disabled={busy}
              onClick={() => {
                setCustomCategory(option); setSaveError("");
              }}>
              {option}<span aria-hidden="true" className="coach-input__radio"/>
            </button>)}
          </div>
          {choice && <div className="coach-input__entry">
            {choice === "saved" && <p>Saved focus · {focus}</p>}
            <label htmlFor="coach-input-detail">{saved ? "Edit coaching note" : "Coaching note"}</label>
            <p id="coach-input-hint">In one sentence, what should they work on?</p>
            <textarea id="coach-input-detail" ref={field} aria-describedby={coachDemo ? "coach-input-hint" : "coach-input-hint coach-input-privacy"} value={detail}
              onChange={event => setDetail(event.target.value)} required maxLength={1000} disabled={busy}
              rows={3}/>
            {saveError && <p className="coach-input__error" role="alert">{saveError}</p>}
            {!coachDemo && <p id="coach-input-privacy" className="coach-input__privacy">{authenticated ? "This note is private to your coach account." : localCoachNotes ? "Offline preview. Notes are saved in this browser." : "Anyone with this report link can read saved notes."}</p>}
          </div>}
        </form>}
      </>}
    </div>
    {!pendingExit && player !== null && choice && <div className="coach-input__save-bar">
      <button className="coach-input__primary" type="submit" form="coach-input-form"
        disabled={!category || !dirty || !detail.trim() || busy || loading || !!loadError}>
        {busy ? "Saving…" : saved ? "Save changes" : "Save note"}
      </button>
    </div>}
  </dialog>;
}
