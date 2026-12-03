import type { CSSProperties } from "react";
import "./chart-checkpoint.css";

// Each lane represents one independent result. Its plotted length sets the
// drawing speed and arrival of its pin, without implying measured split times.
export function ChartCheckpoint({ fraction }: { fraction: number }) {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) return null;
  return <span aria-hidden="true" className="cr-checkpoint" style={{ "--cr-chart-fraction": fraction } as CSSProperties}/>;
}
