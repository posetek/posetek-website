import { useState } from 'react';
import { RepStage } from './TestPosePlayer';
import { postureStage, type Phase, type Posture, type PostureSamples } from './station-replay';

const phases: Phase[] = ['receive', 'pass', 'shot', 'touch', 'plant'];
const label = (p: Posture) => (p.count === 1 ? 'Single sample' : 'Closest to median of ' + p.count)
  + ' · ' + p.side + ' leg · frame ' + p.frame;
const degrees = (n: number) => n.toFixed(1) + '°';

export default function StationPosture({ samples, reference }: { samples: PostureSamples; reference?: PostureSamples }) {
  const [choice, setPicked] = useState<Phase | null>(null);
  const picked = choice && samples[choice] ? choice : phases.find(phase => samples[phase]);
  if (!picked) return null;
  const player = samples[picked]!;
  const trial = reference?.[picked];
  const { replay, shadow } = postureStage(player, trial);
  return <details className="station-more">
    <summary>Posture by phase</summary>
    <div className="station-tabs" role="group" aria-label="Movement phase">
      {phases.map(phase => samples[phase] && <button type="button" key={phase}
        aria-pressed={picked === phase} onClick={() => setPicked(phase)}>{phase[0].toUpperCase() + phase.slice(1)}</button>)}
    </div>
    <p className="stats-caption">Player · {label(player)}</p>
    {trial && shadow && <p className="stats-caption">Gray trial · {label(trial)} · Aligned at hip and scaled to leg length</p>}
    {reference && !trial && <p className="stats-caption">No matching trial sample</p>}
    <RepStage still label={picked + ' posture'} replay={replay} shadow={shadow} reference={null} hold={null} />
    <table className="station-angles">
      <thead><tr><th scope="col">Joint</th><th scope="col">Player</th>{trial && <><th scope="col">Trial</th><th scope="col">Player − trial</th></>}</tr></thead>
      <tbody>{['Ankle', 'Knee', 'Hip'].map((joint, i) => {
        const value = player.angles[i], delta = trial && value - trial.angles[i];
        return <tr key={joint}><th scope="row">{joint}</th><td>{degrees(value)}</td>
          {trial && typeof delta === 'number' && <><td>{degrees(trial.angles[i])}</td><td>{delta > 0 ? '+' : ''}{degrees(delta)}</td></>}
        </tr>;
      })}</tbody>
    </table>
  </details>;
}
