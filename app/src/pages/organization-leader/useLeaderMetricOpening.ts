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
    if (!sheet || used.current) return;
    if (window.matchMedia(reduceMotion).matches) { used.current = true; return; }
    current.current = sheet;
    // Leave the paper rule in place while waiting for the first visible report.
    // Set this before paint so a completed trace never flashes and rewinds.
    sheet.dataset.opening = "waiting";
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting) || current.current !== sheet) return;
      observer.disconnect();
      if (used.current) return;
      used.current = true;
      if (window.matchMedia(reduceMotion).matches) {
        sheet.dataset.opening = "settled";
        return;
      }

      sheet.dataset.opening = "playing";
      const marks = sheet.getAnimations({ subtree: true });
      void Promise.allSettled(marks.map(mark => mark.finished)).then(() => {
        sheet.dataset.opening = "settled";
      });
    });
    observer.observe(sheet);
    return () => {
      observer.disconnect();
      current.current = null;
      sheet.dataset.opening = "settled";
    };
  }, []);
}
