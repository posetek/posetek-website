import { useState } from "react";
import { PlayerClip } from "./PlayersMedia";
import { athletic, technique } from "./testing-stations";

export function TestReel({ drills, paused, onCycle }: {
  drills: typeof athletic | typeof technique;
  paused?: boolean;
  onCycle?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const drill = drills[index];
  return <div className="players-test-reel">
    <PlayerClip key={drill.clip} name={drill.clip} loop={false} paused={paused}
      onEnded={() => {
        const next = (index + 1) % drills.length;
        setIndex(next);
        if (next === 0) onCycle?.();
      }} />
    {"result" in drill
      ? <div className="players-test-result"><span>{drill.title}</span><strong>{drill.result}</strong></div>
      : <table aria-label={drill.title + " comparison"}>
        <thead><tr><th scope="col">{drill.title}</th><th scope="col">Player</th><th scope="col">Pro</th></tr></thead>
        <tbody>{drill.metrics.map(([name, player, pro]) => <tr key={name}>
          <th scope="row">{name}</th><td>{player}</td><td>{pro}</td>
        </tr>)}</tbody>
      </table>}
  </div>;
}

export function PlayersTesting() {
  return <div className="players-examples">
    <figure>
      <TestReel drills={athletic} />
      <figcaption>
        <h3>Athletic tests</h3>
        <p>See how high and far you jump, how fast you sprint and how quickly you change direction.</p>
      </figcaption>
    </figure>
    <figure id="technique-lab">
      <TestReel drills={technique} />
      <figcaption>
        <h3>Technique Lab</h3>
        <p>Watch yourself shoot, pass and dribble alongside a pro in 3D. Compare your touches, movement speed and how your center of mass shifts.</p>
      </figcaption>
    </figure>
  </div>;
}
