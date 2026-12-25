import { useMemo } from "react";
import PassReplay from "../../athlete-portal/player/stats/PassReplay";
import "../../athlete-portal/player/stats/stats.css";
import { loadReplay, type TechniqueTest } from "./station-replay";
import "./station-technique.css";

type Props = { test: TechniqueTest; active?: boolean };

export default function StationTechnique({ test, active = true }: Props) {
  const rep = useMemo(() => loadReplay(test), [test]);
  return <div className="station-technique pt-player">
    <div className="stats-page">
      <div className="pass-sample reviewed-attempt">
        <PassReplay key={test} rep={rep} track={rep.track} active={active} loop
          metrics={(_reference, _gap, filter) => filter} />
      </div>
    </div>
  </div>;
}
