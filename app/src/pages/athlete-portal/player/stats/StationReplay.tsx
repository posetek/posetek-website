import { useEffect, useMemo, useRef, useState } from 'react';
import { getBytes, getStorage, ref } from 'firebase/storage';
import StationPosture from './StationPosture';
import { RepStage } from './TestPosePlayer';
import { checkedReplay, displayedReplay, localTrial, trialShadow, withTrialSpeed } from './station-replay';
import type { StationRep } from './station-results';

const limit = 8 * 1024 * 1024;
type Playback = Awaited<ReturnType<typeof checkedReplay>>;

export default function StationReplay({ item }: { item: StationRep }) {
  const [result, setResult] = useState<Playback>();
  const [trial, setTrial] = useState<Playback>();
  const [originalsOnly, setOriginalsOnly] = useState(false);
  const loadId = useRef(0);
  useEffect(() => {
    if (!item.replay) return;
    let current = true;
    getBytes(ref(getStorage(), item.replay.path), limit)
      .then(bytes => checkedReplay(bytes, item))
      .then(value => { if (current) setResult(value); })
      .catch(() => { if (current) setResult(null); });
    return () => { current = false; };
  }, [item]);
  const replay = useMemo(() => result && displayedReplay(result, originalsOnly), [result, originalsOnly]);
  const shadow = useMemo(() => result && trial ? trialShadow(result, trial, originalsOnly) : null, [result, trial, originalsOnly]);
  const stage = useMemo(() => replay && shadow ? withTrialSpeed(replay, shadow) : replay, [replay, shadow]);
  async function choose(file: File) {
    const id = ++loadId.current;
    let parsed: Playback = null;
    try {
      if (file.size <= limit) parsed = localTrial(JSON.parse(await file.text()), item);
    } catch { /* Keep the athlete's own replay available. */ }
    if (id === loadId.current) setTrial(parsed);
  }
  return <>
    {stage ? <>
      <RepStage replay={stage} shadow={shadow} reference={null} hold={null} label={item.drillTitle} />
      {(result?.recovered.size || trial?.recovered.size || 0) > 0 && <label className="stats-caption">
        <input type="checkbox" checked={originalsOnly} onChange={event => setOriginalsOnly(event.target.checked)} /> Original ball detections only
        {!originalsOnly && ' · Includes estimated positions'}
      </label>}
      <details className="station-more">
        <summary>{shadow ? 'Trial ghost on' : 'Compare with a trial'}</summary>
        <label className="stats-caption">Approved trial JSON · Stays on this device
          <input type="file" accept=".json,application/json" onChange={event => {
            const file = event.target.files?.[0];
            if (file) void choose(file);
            event.target.value = '';
          }} />
        </label>
        {trial !== undefined && <p role="status" className="stats-caption">{shadow
          ? item.drill === 'finishPass' ? 'Gray ghost aligned at strike' : 'Gray ghost aligned at the start'
          : 'Trial unavailable. Check the drill, approved file and contact data.'}</p>}
        {shadow && <button className="stats-text-button" type="button" onClick={() => { loadId.current++; setTrial(undefined); }}>Remove ghost</button>}
      </details>
    </> : <p className="stats-caption" role="status">{result === undefined ? 'Loading pose…' : 'Pose replay unavailable'}</p>}
    {result && <StationPosture samples={result.posture} reference={shadow ? trial?.posture : undefined} />}
    {result?.distances.some(x => x !== '—') && <details className="station-more">
      <summary>Touch distances</summary>
      <dl>{result.distances.map((distance, i) => <div key={i}><dt>Touch {i + 1}</dt><dd>{distance}</dd></div>)}</dl>
    </details>}
  </>;
}
