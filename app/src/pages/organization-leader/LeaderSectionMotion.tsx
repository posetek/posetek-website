import { useLayoutEffect, useRef, type ReactNode } from "react";
import { onLeaderEntry } from "./leaderMotion";

export function LeaderReportSections({ children, charts = false }: { children: ReactNode; charts?: boolean }) {
  const group = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const cards = group.current?.querySelectorAll<HTMLElement>(charts ? ".insights-card" : ".leader-panel");
    const cleanups = Array.from(cards ?? [], card => {
      card.dataset.reportEntry = "waiting";
      return onLeaderEntry(card, () => { card.dataset.reportEntry = "playing"; }, () => { card.dataset.reportEntry = "settled"; });
    });
    return () => cleanups.forEach(cleanup => cleanup());
  }, [charts]);
  return <div className="leader-report-sections" ref={group}>{children}</div>;
}
