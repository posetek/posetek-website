import { useEffect, useRef, useState, type ReactNode } from "react";

const sections = {
  input: { title: "Coaches Input", detail: "Set a player’s training focus." },
  results: { title: "Team Results", detail: "Testing dates, standings and player results." },
  messages: { title: "Messages", detail: "Open a player’s conversation." },
  activity: { title: "Athlete Follow Up", detail: "Sign-ins, completed workouts and time." },
} as const;
export type ReportSection = keyof typeof sections;
export type ReportNavigation = {
  section: ReportSection | null;
  firstInput: boolean;
  open: (section: ReportSection) => void;
  close: () => void;
};

export function useReportNavigation(hasInput: boolean): ReportNavigation {
  const [section, setSection] = useState<ReportSection | null>(hasInput ? "input" : "results");
  const [firstInput, setFirstInput] = useState(hasInput);
  function open(next: ReportSection) {
    setFirstInput(false);
    setSection(next);
  }
  function close() {
    if (section === "input" && firstInput) {
      open("results");
      return;
    }
    setSection(null);
    requestAnimationFrame(() => document.getElementById(`cr-card-${section}`)?.focus({ preventScroll: true }));
  }
  return { section, firstInput, open, close };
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

export function ReportDialog({ section, team, close, children }: {
  section: ReportSection; team: string; close: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const priorOverflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = "hidden";
    heading.current?.focus({ preventScroll: true });
    return () => {
      element.close();
      document.body.style.overflow = priorOverflow;
    };
  }, []);
  const title = sections[section].title;
  return <dialog ref={dialog} className={`cr-dialog cr-dialog--${section}`} aria-labelledby="cr-dialog-heading"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="cr-dialog-head">
      <div><p>{team}</p><h2 ref={heading} tabIndex={-1} id="cr-dialog-heading">{title}</h2></div>
      <button type="button" className="cr-dialog-close" aria-label={`Close ${title}`} onClick={close}>Close</button>
    </header>
    <div className="cr-dialog-body">{children}</div>
  </dialog>;
}
