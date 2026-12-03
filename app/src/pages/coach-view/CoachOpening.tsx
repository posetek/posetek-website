import { createContext, useCallback, useContext, useLayoutEffect, useRef, type ReactNode } from "react";

const PlayOpening = createContext<((rule: HTMLElement) => void) | null>(null);

export function developCoachHeading(rule: HTMLElement) {
  rule.classList.add("tn-coach-opening");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  rule.dataset.develop = "";
  const settle = (event: AnimationEvent) => {
    if (event.animationName !== "tn-coach-develop") return;
    delete rule.dataset.develop;
    rule.removeEventListener("animationend", settle);
    rule.removeEventListener("animationcancel", settle);
  };
  rule.addEventListener("animationend", settle);
  rule.addEventListener("animationcancel", settle);
}

export function CoachOpening({ children }: { children: ReactNode }) {
  const played = useRef(false);
  const playOnce = useCallback((rule: HTMLElement) => {
    if (played.current) return;
    played.current = true;
    developCoachHeading(rule);
  }, []);
  return <PlayOpening.Provider value={playOnce}>{children}</PlayOpening.Provider>;
}

// The first heading may belong to the team chooser, Coaches Input, or read-only results.
// A new team can remount its dialog without starting the route's opening again.
export function CoachOpeningRule() {
  const playOnce = useContext(PlayOpening);
  const rule = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (rule.current) playOnce?.(rule.current);
  }, [playOnce]);
  return playOnce ? <span ref={rule} className="tn-coach-rule" aria-hidden="true" /> : null;
}
