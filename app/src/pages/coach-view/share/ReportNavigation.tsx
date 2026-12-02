import { afterReportDialogExit, openReportDialog } from "./reportDialog";
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

const sections = {
  input: { title: "Coaches Input", detail: "Choose what each player works on next." },
  results: { title: "Team Results", detail: "Compare test scores and explore the roster." },
  messages: { title: "Messages", detail: "View contacts and conversations." },
  activity: { title: "Athlete Follow Up", detail: "See who signed in and completed a workout." },
} as const;
export type ReportSection = keyof typeof sections;
export type ReportNavigation = {
  reportRef?: RefObject<HTMLElement | null>;
  section: ReportSection | null;
  firstInput: boolean;
  open: (section: ReportSection) => void;
  close: () => void;
};

export function useReportNavigation(hasInput: boolean): ReportNavigation {
  const reportRef = useRef<HTMLElement>(null);
  const returnToCard = useRef<ReportSection | null>(null);
  const [section, setSection] = useState<ReportSection | null>(hasInput ? "input" : "results");
  const [firstInput, setFirstInput] = useState(hasInput);
  useLayoutEffect(() => {
    if (section !== null || !returnToCard.current) return;
    reportRef.current?.querySelector<HTMLElement>(`#cr-card-${returnToCard.current}`)?.focus({ preventScroll: true });
    returnToCard.current = null;
  }, [section]);
  function afterExit(next: () => void) {
    afterReportDialogExit(reportRef.current?.querySelector<HTMLDialogElement>("dialog[open]") ?? null, next);
  }
  function open(next: ReportSection) {
    if (next === section) return;
    afterExit(() => {
      setFirstInput(false);
      setSection(next);
    });
  }
  function close() {
    if (section === "input" && firstInput) {
      open("results");
      return;
    }
    afterExit(() => {
      returnToCard.current = section;
      setSection(null);
    });
  }
  return { section, firstInput, open, close, reportRef };
}

export function SectionCards({ open, canAddNotes }: { open: (section: ReportSection) => void; canAddNotes: boolean }) {
  return <nav className="cr-cards" aria-label="Report sections">
    {(Object.keys(sections) as ReportSection[]).map(section => {
      const { title, detail } = sections[section];
      return <button id={`cr-card-${section}`} key={section} type="button" aria-haspopup="dialog" aria-label={title}
        aria-describedby={`cr-card-detail-${section}`} onClick={() => open(section)}>
        <strong>{title}</strong><span id={`cr-card-detail-${section}`}>{section === "input" && !canAddNotes ? "Read-only report" : detail}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m7.5 4.5 5.5 5.5-5.5 5.5"/></svg>
      </button>;
    })}
  </nav>;
}

export function ReportDialog({ section, teamPicker, teamTab, close, children }: {
  section: ReportSection; teamPicker?: ReactNode; teamTab?: string; close: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const closeDialog = openReportDialog(element);
    heading.current?.focus({ preventScroll: true });
    return closeDialog;
  }, []);
  const title = sections[section].title;
  return <dialog ref={dialog} className={`cr-dialog cr-dialog--${section}`} aria-labelledby="cr-dialog-heading"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="cr-dialog-head">
      <div><h2 ref={heading} tabIndex={-1} id="cr-dialog-heading">{title}</h2>{teamPicker}</div>
      <button type="button" className="cr-dialog-close" aria-label={`Close ${title}`} onClick={close}>Close</button>
    </header>
    <div className="cr-dialog-body" id="cr-panel-content" role={teamTab ? "tabpanel" : undefined} aria-labelledby={teamTab}>{children}</div>
  </dialog>;
}
