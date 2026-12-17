import { useLayoutEffect, useRef } from "react";
import "./team-tabs.css";

export type TeamChoices = {
  names: string[];
  active: number;
  status?: string;
  onSelect: (index: number) => void;
};

export function TeamTabs({ names, active, onSelect, label, controls, status }: TeamChoices & {
  label: string;
  controls: string;
}) {
  const id = names.length > 2 ? controls + "-select" : controls + "-tab-" + active;
  const focusTeam = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (focusTeam.current !== active) return;
    focusTeam.current = null;
    document.getElementById(id)?.focus({ preventScroll: true });
  }, [id, active]);
  if (names.length < 2) return null;
  function choose(index: number) {
    if (index === active && !status) return;
    focusTeam.current = index;
    onSelect(index);
  }
  if (names.length > 2) return <><label className="cr-team-select">
    Team
    <select id={controls + "-select"} value={active} aria-controls={controls}
      onChange={event => choose(Number(event.currentTarget.value))}>
      {names.map((name, i) => <option key={i} value={i}>{name}</option>)}
    </select>
  </label>{status && <small role="status">{status}</small>}</>;
  return <><div className="cr-team-tabs" role="tablist" aria-label={label}>
    {names.map((name, i) => <button key={i} type="button" role="tab" id={controls + "-tab-" + i}
      aria-controls={controls} aria-selected={active === i} tabIndex={active === i ? 0 : -1}
      onClick={() => choose(i)}
      onKeyDown={event => {
        const index = ({ ArrowRight: (i + 1) % names.length, ArrowLeft: (i + names.length - 1) % names.length,
          Home: 0, End: names.length - 1 } as Record<string, number>)[event.key];
        if (index === undefined) return;
        event.preventDefault();
        choose(index);
      }}>{name}</button>)}
  </div>{status && <small role="status">{status}</small>}</>;
}
