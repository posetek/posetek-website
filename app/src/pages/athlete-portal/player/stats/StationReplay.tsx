import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getBytes, getStorage, ref } from 'firebase/storage';
import StationCamera from './StationCamera';
import StationPosture from './StationPosture';
import { RepStage } from './TestPosePlayer';
import { checkedReplay, displayedReplay, localTrial, trialShadow, withTrialSpeed } from './station-replay';
import type { StationRep } from './station-results';

const limit = 8 * 1024 * 1024;
type Playback = Awaited<ReturnType<typeof checkedReplay>>;

type Mode = 'camera' | 'ghost' | 'pose';
type Props = { item: StationRep; children: ReactNode; active?: boolean };

export default function StationReplay({ item, children, active = true }: Props) {
  const [result, setResult] = useState<Playback | undefined>(item.replay ? undefined : null);
  const [choice, setChoice] = useState<Mode | null>(null);
  const [cameraFailed, setCameraFailed] = useState(false);
  const failed = useCallback(() => { setCameraFailed(true); setChoice(null); }, []);
  const clock = useRef<number | null>(null);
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
    if (id === loadId.current) { setTrial(parsed); setChoice(null); }
  }
  const camera = item.video && !cameraFailed;
  const mode = choice ?? (shadow ? 'ghost' : camera ? 'camera' : 'pose');
  const views: [Mode, string][] = [];
  if (shadow) views.push(['ghost', 'Ghost']);
  if (camera) views.push(['camera', 'Camera']);
  if (stage) views.push(['pose', 'Pose']);
  return <>
    {(camera || stage) && <div className="station-media">
      <div className="station-modes" role="group" aria-label="Replay view">
        {views.map(([key, label]) => <button key={key} type="button" aria-pressed={mode === key}
          onClick={() => setChoice(key)}>{label}</button>)}
      </div>
      {active && (mode === 'camera' ? <StationCamera motion={replay?.sequence} start={result?.start} item={item} clock={clock} onFailure={failed} />
        : stage && <RepStage replay={mode === 'ghost' ? stage : replay!} shadow={mode === 'ghost' ? shadow : null}
          clock={clock} start={result?.start} reference={null} hold={null} label={item.drillTitle} />)}
    </div>}
    {cameraFailed && <p className="stats-caption" role="status">Recording unavailable.{' '}
      <button className="stats-text-button" type="button" onClick={() => { setCameraFailed(false); setChoice('camera'); }}>Retry camera</button></p>}
    {!camera && !stage && !cameraFailed && <p className="stats-caption" role="status">{result === undefined ? 'Loading pose…' : 'No recording available for this rep'}</p>}
    {children}
    {stage && <>
      {mode !== 'camera' && (result?.recovered.size || trial?.recovered.size || 0) > 0 && <label className="stats-caption">
        <input type="checkbox" checked={originalsOnly} onChange={event => setOriginalsOnly(event.target.checked)} /> Original ball detections only
        {!originalsOnly && ' · Includes estimated positions'}
      </label>}
      <details className="station-more">
        <summary>{shadow ? mode === 'ghost' ? 'Trial ghost on' : 'Trial loaded' : 'Compare with a trial'}</summary>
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
        {shadow && <button className="stats-text-button" type="button" onClick={() => { loadId.current++; setTrial(undefined); setChoice(null); }}>Remove ghost</button>}
      </details>
    </>}
    {result && <StationPosture samples={result.posture} reference={shadow ? trial?.posture : undefined} />}
    {result?.distances.some(x => x !== '—') && <details className="station-more">
      <summary>Touch distances</summary>
      <dl>{result.distances.map((distance, i) => <div key={i}><dt>Touch {i + 1}</dt><dd>{distance}</dd></div>)}</dl>
    </details>}
  </>;
}
