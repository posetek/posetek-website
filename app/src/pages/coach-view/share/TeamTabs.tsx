import { useLayoutEffect } from "react";
import { afterReportDialogExit } from "./reportDialog";
import "./team-tabs.css";

// A signed-in team switch can replace the entire report while its new roster loads.
let requestedFocus: { id: string; team: string; expires: number } | undefined;

export type TeamChoices = {
  names: string[];
  active: number;
  onSelect: (index: number) => void;
};

export function TeamTabs({ names, active, onSelect, label, controls }: TeamChoices & {
  label: string;
  controls: string;
}) {
  const id = names.length > 2 ? controls + "-select" : controls + "-tab-" + active;
  const name = names[active];
  useLayoutEffect(() => {
    const intent = requestedFocus;
    if (!intent || intent.id !== id || intent.team !== name) return;
    const frame = requestAnimationFrame(() => {
      if (requestedFocus !== intent) return;
      requestedFocus = undefined;
      const node = document.getElementById(id);
      if (performance.now() <= intent.expires && node && !node.closest("[inert]")) node.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [id, name]);
  if (names.length < 2) return null;
  function choose(index: number, control: HTMLElement) {
    if (index === active) return;
    afterReportDialogExit(control.closest("dialog"), () => {
      requestedFocus = { id: names.length > 2 ? controls + "-select" : controls + "-tab-" + index,
        team: names[index], expires: performance.now() + 15000 };
      onSelect(index);
    });
  }
  if (names.length > 2) return <label className="cr-team-select">
    Team
    <select id={controls + "-select"} value={active} aria-controls={controls}
      onChange={event => choose(Number(event.currentTarget.value), event.currentTarget)}>
      {names.map((name, i) => <option key={i} value={i}>{name}</option>)}
    </select>
  </label>;
  return <div className="cr-team-tabs" role="tablist" aria-label={label}>
    {names.map((name, i) => <button key={i} type="button" role="tab" id={controls + "-tab-" + i}
      aria-controls={controls} aria-selected={active === i} tabIndex={active === i ? 0 : -1}
      onClick={event => choose(i, event.currentTarget)}
      onKeyDown={event => {
        const index = ({ ArrowRight: (i + 1) % names.length, ArrowLeft: (i + names.length - 1) % names.length,
          Home: 0, End: names.length - 1 } as Record<string, number>)[event.key];
        if (index === undefined) return;
        event.preventDefault();
        choose(index, event.currentTarget);
      }}>{name}</button>)}
  </div>;
}
