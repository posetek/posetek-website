import { useCallback } from "react";
import { onLeaderEntry } from "./leaderMotion";

export default function useLeaderMetricOpening() {
  return useCallback((sheet: HTMLDListElement | null) => {
    if (!sheet) return;
    const measuredPins = sheet.querySelectorAll('.leader-metric[data-measured="true"] .leader-checkpoint-pin');
    const lastPin = measuredPins.item(measuredPins.length - 1);
    if (!lastPin) return;
    const settle = () => { sheet.dataset.opening = "settled"; };
    const didFinish = (event: AnimationEvent) => {
      if (event.target === lastPin && event.animationName === "leader-checkpoint-press") settle();
    };
    sheet.dataset.opening = "waiting";
    sheet.addEventListener("animationend", didFinish);
    const stop = onLeaderEntry(sheet, () => { sheet.dataset.opening = "playing"; }, settle);
    return () => {
      stop();
      sheet.removeEventListener("animationend", didFinish);
    };
  }, []);
}
