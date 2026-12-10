import { useCallback } from "react";
import { onLeaderEntry } from "../../organization-leader/leaderMotion";

// Keep the opening with the console, even when a tab change remounts its report.
const seen = new WeakMap<Element, Set<string>>();

export function useAdminDataOpening(kind: "metrics" | "directory", hasData: boolean) {
  return useCallback((sheet: HTMLElement | null) => {
    const consoleRoot = sheet?.closest(".admin-track-notes");
    if (!sheet || !consoleRoot || !hasData) return;
    const history = seen.get(consoleRoot) ?? new Set<string>();
    seen.set(consoleRoot, history);
    if (history.has(kind)) return;

    const settle = () => {
      history.add(kind);
      delete sheet.dataset.adminDataOpening;
    };
    const end = (event: AnimationEvent) => {
      if (event.animationName === "admin-data-checkpoint") settle();
    };
    sheet.addEventListener("animationend", end);
    sheet.addEventListener("animationcancel", end);
    const disconnect = onLeaderEntry(sheet, () => {
      if (kind === "directory" && !sheet.querySelector('[data-positive="true"]')?.getClientRects().length) {
        settle();
        return;
      }
      history.add(kind);
      sheet.dataset.adminDataOpening = kind;
    }, settle);
    return () => {
      disconnect();
      sheet.removeEventListener("animationend", end);
      sheet.removeEventListener("animationcancel", end);
      delete sheet.dataset.adminDataOpening;
    };
  }, [kind, hasData]);
}
