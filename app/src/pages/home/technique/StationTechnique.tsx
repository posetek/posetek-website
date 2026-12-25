import { useMemo } from "react";
import PassReplay from "../../athlete-portal/player/stats/PassReplay";
import "../../athlete-portal/player/stats/stats.css";
import { loadReplay, stationEndHold, type TechniqueTest } from "./station-replay";
import "./station-technique.css";

type Props = { test: TechniqueTest; onAdvance: () => void; active?: boolean };

export default function StationTechnique({ test, onAdvance, active = true }: Props) {
  const rep = useMemo(() => loadReplay(test), [test]);
  return <div className="station-technique pt-player">
    <div className="stats-page">
      <div className="pass-sample reviewed-attempt">
        <PassReplay key={test} rep={rep} track={rep.track} active={active}
          onAdvance={onAdvance} endHoldSeconds={stationEndHold} metrics={() => null} />
      </div>
    </div>
  </div>;
}
