import { useState } from 'react';
import { edges, type Point } from './pass-scene';
import { overlay, typical, type Movement, type Phase } from './movement';

const labels: Record<string, string> = {
  receive: 'Receive', setup: 'Setup', touch: 'Contact', pass: 'Pass', shot: 'Impact', plant: 'Mid-plant', extra: 'Extra',
};
const bones = [...edges, [0, 1], [0, 2]];
const degrees = (v?: number | null) => v == null ? '—' : v.toFixed(0) + '°';

function Posture({ pose, ghost }: { pose: Phase; ghost?: Phase }) {
  const [angle, setAngle] = useState(66);
  const yaw = angle * Math.PI / 180;
  const other = ghost && overlay(ghost, pose);
  function project([x, y, z]: Point, scale: number) {
    return [100 + scale * (x * Math.cos(yaw) + y * Math.sin(yaw)), 94 - scale * z];
  }
  function draw(joints: Point[], d1 = false) {
    const points = joints.map(p => project(p, d1 ? 84 / pose.legLength : 84));
    return <g color={d1 ? '#c5a2ff' : 'white'} opacity={d1 ? .45 : 1}>
      {bones.map(([a, b]) => <line key={a + '-' + b} x1={points[a][0]} y1={points[a][1]}
        x2={points[b][0]} y2={points[b][1]} stroke="currentColor" strokeLinecap="round" strokeWidth="3" />)}
      {[0, 7, 8, 9, 10, 11, 12].map(i => <circle key={i} cx={points[i][0]} cy={points[i][1]} r={i ? 3 : 6} fill="currentColor" />)}
    </g>;
  }
  const ball = pose.ball && project(pose.ball, 84);
  return <div className="movement-pose">
    <svg viewBox="0 0 200 200" tabIndex={0} role="slider" aria-label="Rotate posture"
      aria-valuenow={angle} aria-valuemin={0} aria-valuemax={360} aria-valuetext={degrees(angle)}
      onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setAngle(a => (a + e.movementX + 360) % 360); }}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          setAngle(a => (a + (e.key === 'ArrowLeft' ? 345 : 15)) % 360);
        }
      }}>
      {other && draw(other, true)}
      {draw(pose.joints)}
      {ball && <circle cx={ball[0]} cy={ball[1]} r="6" fill="#ff992c" />}
    </svg>
    <table aria-label="Joint angles">
      <thead><tr><th>Joint</th><th>You</th>{other && <><th>D1</th><th aria-label="Difference">Δ</th></>}</tr></thead>
      <tbody>{['Ankle', 'Knee', 'Hip'].map((name, i) => {
        const you = pose.angles[i], d1 = ghost?.angles[i];
        const delta = you != null && d1 != null ? you - d1 : null;
        return <tr key={name}><th scope="row">{name}</th><td>{degrees(you)}</td>
          {other && <><td>{degrees(d1)}</td><td>{delta != null && delta > 0 && '+'}{degrees(delta)}</td></>}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

export default function MovementDetails({ movement, reference }: { movement: Movement; reference?: Movement }) {
  const [open, setOpen] = useState(false), [pick, setPick] = useState('');
  const kinds = Object.keys(labels).filter(k => movement.phases.some(p => p.kind === k));
  const kind = kinds.includes(pick) ? pick : kinds[0];
  const count = movement.phases.filter(p => p.kind === kind).length;
  const pose = open && typical(movement, kind);
  const other = pose && reference ? typical(reference, kind) : undefined;
  const { touches, estimated, medianComHeightCm, bodyCoveragePct, ballCoveragePct, longestBallGapS } = movement;
  return <div className="pass-metrics">
    <details onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>Movement</summary>
      {open && <div className="movement-content">
        {kinds.length > 1 && <div className="station-picker" role="group" aria-label="Movement phase">
          {kinds.map(k => <button type="button" key={k} onClick={() => setPick(k)} aria-pressed={kind === k}>{labels[k]}</button>)}
        </div>}
        {pose ? <>
          <strong>{count === 1 ? labels[kind] + ' · Single sample' : 'Typical posture · ' + count + ' samples in this rep'}</strong>
          <Posture pose={pose} ghost={other} />
          <small>{pose.side === 'left' ? 'Left' : 'Right'} foot · {labels[kind]} {pose.number} · {estimated ? 'Estimated' : 'Recorded'}</small>
          {count > 1 && <small>This frame is closest to your median posture in this rep.</small>}
          {other && <small>D1 is matched to your size and active foot. Differences are yours minus D1.</small>}
        </> : <small>{movement.reason === 'Single-camera pose'
          ? 'Posture unavailable. This pass has only one camera angle.' : 'No supported posture samples for this rep.'}</small>}
        {medianComHeightCm != null && <small>Estimated center of mass · {medianComHeightCm.toFixed(2)} cm median height</small>}
        {touches.length > 0 && <>
          <strong>Hips to ball · {estimated ? 'Estimated' : 'At contact'}</strong>
          <div className="movement-touches">{touches.map((touch, i) =>
            <div key={i}><small>Touch {i + 1}</small><b>{touch.uncertain ? 'Uncertain' : touch.distanceCm == null ? 'Missing' : touch.distanceCm.toFixed(1) + ' cm'}</b></div>)}
          </div>
        </>}
        {ballCoveragePct != null && bodyCoveragePct != null && <small>Tracked · Ball {ballCoveragePct.toFixed()}% · Body {bodyCoveragePct.toFixed()}%</small>}
        {longestBallGapS != null && <small>Longest ball gap · {longestBallGapS.toFixed(2)} s{estimated && ' · Includes fitted positions'}</small>}
      </div>}
    </details>
  </div>;
}
