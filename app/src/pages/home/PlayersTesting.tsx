import { useState } from "react";
import { PlayerClip } from "./PlayersMedia";

// Each file contains one attempt above its own tracking. The results stay with that
// attempt, including when the browser shows only the poster for reduced motion.
const athletic = [
  { clip: "jump", title: "Vertical jump", result: "49.7 cm" },
  { clip: "broadJump", title: "Broad jump", result: "2.41 m" },
  { clip: "sprint", title: "Sprint", result: "2.63 s" },
  { clip: "turn", title: "Change of direction", result: "5.34 s" },
] as const;

const technique = [
  {
    clip: "shooting", title: "Shooting",
    metrics: [
      ["Shot speed", "17.52 m/s", "20.41 m/s"],
      ["Knee at strike", "66.8°", "48.3°"],
      ["Hip at strike", "51.6°", "55.0°"],
    ],
  },
  {
    clip: "passing", title: "Passing",
    metrics: [
      ["Pass speed", "17.25 m/s", "15.74 m/s"],
      ["Touch to pass", "0.93 s", "0.72 s"],
      ["Touches", "2", "2"],
    ],
  },
  {
    clip: "dribbling", title: "Dribbling",
    metrics: [
      ["Median speed", "2.3 m/s", "2.7 m/s"],
      ["Touches", "7", "6"],
      ["Course time", "4.08 s", "3.26 s"],
    ],
  },
] as const;

function TestReel({ drills }: { drills: typeof athletic | typeof technique }) {
  const [index, setIndex] = useState(0);
  const drill = drills[index];
  return <div className="players-test-reel">
    <PlayerClip key={drill.clip} name={drill.clip} loop={false}
      onEnded={() => setIndex(current => (current + 1) % drills.length)} />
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
