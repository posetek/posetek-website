import { useState } from "react";
import { PlayerClip } from "../home/PlayersMedia";
import { athletic, technique } from "../home/testing-stations";

// Previous scores are illustrative. The new measurements are the results
// attached to each Players clip. A lower time is better.
const [jump, , sprint] = athletic;
const [shot, pass, dribble] = technique;
const results = [
  { clip: shot.clip, name: "Shot speed", before: "16.10 m/s", now: shot.metrics[0][1], improved: true },
  { clip: sprint.clip, name: "Sprint", before: "2.78 s", now: sprint.result, improved: true },
  { clip: "control", name: "Ball Mastery", before: "89", now: "93", improved: true },
  { clip: jump.clip, name: "Vertical jump", before: "46.2 cm", now: jump.result, improved: true },
  { clip: dribble.clip, name: "Dribble course", before: "4.40 s", now: dribble.metrics[2][1], improved: true },
  { clip: pass.clip, name: "Touch to pass", before: "0.86 s", now: pass.metrics[1][1], improved: false },
] as const;

export function Retesting({ paused }: { paused: boolean }) {
  const [index, setIndex] = useState(0);
  const [automatic, setAutomatic] = useState(true);
  const selected = results[index];
  return <div className="club-results">
    <figure className="club-replay">
      <div className="players-test-reel">
        <PlayerClip key={selected.clip} name={selected.clip} paused={paused} loop={!automatic}
          onEnded={() => setIndex((index + 1) % results.length)} />
        <div className="players-test-result"><span>{selected.name}</span><strong>{selected.now}</strong></div>
      </div>
    </figure>
    <div className="club-data">
      <div className="players-week-label">
        <span>Player progress</span>
        <button type="button" onClick={() => setAutomatic(!automatic)}>
          {automatic ? "Stay on this test" : "Play all tests"}
        </button>
      </div>
      <table aria-label="Player results from two testing days">
        <thead><tr><th scope="col">Test</th><th scope="col">Last time</th><th scope="col">This time</th></tr></thead>
        <tbody>{results.map((result, i) =>
          <tr key={result.name} data-current={index === i}>
            <th scope="row"><button type="button" aria-pressed={index === i} onClick={() => {
              setIndex(i);
              setAutomatic(false);
            }}>{result.name}</button></th>
            <td>{result.before}</td>
            <td>{result.now} <span aria-label={result.improved ? "improved" : "slower"} role="img">{result.improved ? "↗" : "↘"}</span></td>
          </tr>
        )}</tbody>
      </table>
      <div className="club-focus">
        <h3>New focus area</h3>
        <p>First touch. The pass took 0.07 seconds longer to release. Work on receiving into space and passing on the next touch.</p>
      </div>
    </div>
  </div>;
}
