import { useEffect, useState } from "react";
import "../../styles/track-notes.css";
import "../../../fieldkit/assets/track-notes-fonts.css";
import "./leader-opening-rule.css";

export default function LeaderOpeningRule() {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const settleIfReduced = () => { if (preference.matches) setSettled(true); };
    settleIfReduced();
    preference.addEventListener("change", settleIfReduced);
    return () => preference.removeEventListener("change", settleIfReduced);
  }, []);
  return <span className="leader-opening-rule" aria-hidden="true">
    <i data-settled={settled || undefined} onAnimationEnd={() => setSettled(true)} />
  </span>;
}
