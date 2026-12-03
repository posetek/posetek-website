import { useCallback, useEffect, useRef } from "react";

const reduceMotion = "(prefers-reduced-motion: reduce)";

// This hook lives on the signed-in workspace. Filtering and navigation can
// replace the metric sheet without granting the visit another opening.
export default function useLeaderMetricOpening() {
  const used = useRef(false);
  const current = useRef<HTMLDListElement | null>(null);

  useEffect(() => {
    const media = window.matchMedia(reduceMotion);
    const respectPreference = ({ matches }: MediaQueryList | MediaQueryListEvent) => {
      if (!matches) return;
      used.current = true;
      if (current.current) current.current.dataset.opening = "settled";
    };
    respectPreference(media);
    media.addEventListener("change", respectPreference);
    return () => media.removeEventListener("change", respectPreference);
  }, []);

  return useCallback((sheet: HTMLDListElement | null) => {
    if (!sheet) return;
    // React can detach and reattach the ref while the very same sheet remains
    // visible. Preserve its in-flight CSS and reattach completion listeners.
    const inFlight = sheet.dataset.opening === "playing";
    if (used.current && !inFlight) return;
    const settle = () => { sheet.dataset.opening = "settled"; };
    if (window.matchMedia(reduceMotion).matches) { used.current = true; settle(); return; }
    current.current = sheet;
    const measuredPins = sheet.querySelectorAll('.leader-metric[data-measured="true"] .leader-checkpoint-pin');
    const lastPin = measuredPins.item(measuredPins.length - 1);
    const didFinish = (event: AnimationEvent) => {
      if (event.target === lastPin && event.animationName === "leader-checkpoint-press") settle();
    };
    const didCancel = (event: AnimationEvent) => {
      if (event.animationName.startsWith("leader-")) settle();
    };
    // The first measured checkpoint can have a delayed start. Settle from the
    // final pin's real event, independently of when WebKit computes the styles.
    sheet.addEventListener("animationend", didFinish);
    sheet.addEventListener("animationcancel", didCancel);
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting) || current.current !== sheet) return;
      observer.disconnect();
      if (used.current) return;
      used.current = true;
      if (!lastPin || window.matchMedia(reduceMotion).matches) settle();
      else sheet.dataset.opening = "playing";
    });
    if (!inFlight) {
      // Set this before paint so a completed trace never flashes and rewinds.
      sheet.dataset.opening = "waiting";
      observer.observe(sheet);
    }
    return () => {
      observer.disconnect();
      sheet.removeEventListener("animationend", didFinish);
      sheet.removeEventListener("animationcancel", didCancel);
      current.current = null;
      queueMicrotask(() => { if (!sheet.isConnected) settle(); });
    };
  }, []);
}
