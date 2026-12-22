import { useState } from 'react';
import PassReplay from './PassReplay';
import { liveTouches, parseSolo, parseTrial, timeComparison, value, type Lap, type PassSampleData } from './pass-scene';

// Local preview only. Copy these files from mobile tools/stats-handoff/{samples,ghost/samples}
// into app with a .local suffix. Keep the list explicit so other recordings stay private.
const files = import.meta.glob<string>([
  '/pair-02.json.local', '/rep-02.json.local', '/rep-03.json.local',
  '/standing-lap.json.local', '/rep-10.json.local', '/rep-11.json.local',
], { query: '?raw', import: 'default', eager: true });
const dribbles = [
  parseTrial(files['/rep-11.json.local'] ?? '', files['/rep-10.json.local'] ?? '', 'Dribble'),
  parseSolo(files['/standing-lap.json.local'] ?? '', 'Dribble'),
].filter(rep => rep !== null);
const passes = [
  parseTrial(files['/rep-03.json.local'] ?? '', files['/rep-02.json.local'] ?? ''),
  parseSolo(files['/pair-02.json.local'] ?? ''),
].filter(rep => rep !== null);

const splits = [['middle', 'Middle gate'], ['outer', 'Outer gate'], ['finish', 'Back to center']] as const;

function subtitle(rep: PassSampleData) {
  if (rep.lap) return (rep.side === 'Standing start' ? rep.side : rep.side + ' return') + ' · Estimated';
  return rep.side + (rep.manual ? ' gate · Estimated' : ' · Athlete only');
}

export default function PassSample() {
  const [open, setOpen] = useState<PassSampleData | null>(null);
  function group(samples: PassSampleData[], label: string, result: string) {
    if (!samples.length) return null;
    return <section className="stats-pose pass-sample" aria-label={label}>
      <div className="pass-title"><strong>Technique Lab · {label}</strong><span>{result}</span></div>
      {samples.map(rep => <button type="button" key={rep.title} className="pass-summary"
        aria-expanded={open === rep} onClick={() => setOpen(open === rep ? null : rep)}>
        <span><strong>{rep.title}</strong><small>{subtitle(rep)}</small></span>
        <strong>{rep.time}</strong>
        <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="15" fill="currentColor" />
          <path d={open === rep ? 'M9 18l7-7 7 7-2 2-5-5-5 5z' : 'M12 9v14l11-7z'} fill="#0e2a1d" />
        </svg>
      </button>)}
      {open && samples.includes(open) && (open.track ? <PassReplay key={open.title} rep={open} track={open.track}
        progress={(time, d1, jump) => open.lap && <LapProgress lap={open.lap} ghost={d1?.lap} time={time} jump={jump} />}
        metrics={(d1, gap) => <Metrics rep={open} d1={d1} gap={gap} />} /> :
        <><p className="stats-subheadline">Replay unavailable for this result.</p><Metrics rep={open} /></>)}
    </section>;
  }
  return <>{group(dribbles, 'Dribbling samples', 'Full lap')}{group(passes, 'Passing samples', 'Box to gate')}</>;
}

function Metrics({ rep, d1, gap }: { rep: PassSampleData; d1?: PassSampleData['reference']; gap?: number | null }) {
  const { lap, metrics } = rep;
  function metric(name: string, a: number | undefined, b: number | undefined, unit: string) {
    const delta = a != null && b != null && Number.isFinite(a) && Number.isFinite(b) ? a - b : null;
    const format = (v?: number) => unit ? value(v, unit) : v ?? '—';
    const signed = delta == null ? '—' : (Math.abs(delta) < .005 ? '' : delta < 0 ? '−' : '+') + format(Math.abs(delta));
    return <tr key={name}><th scope="row">{name}</th><td>{format(a)}</td>
      {d1 && <><td>{format(b)}</td><td>{signed}</td></>}</tr>;
  }
  const comparison = timeComparison(metrics.time, d1?.metrics.time, !!lap);
  const solo = rep.side === 'Standing start';
  return <div className="pass-metrics">
    <div className="pass-result">
      <div><small>{lap ? 'Full lap · estimate' : rep.manual ? 'Box to gate · estimate' : 'Box to gate'}</small><strong>{rep.time}</strong></div>
      {d1 && comparison && <div><b>{comparison}</b><span>D1 time {value(d1.metrics.time, 's')}</span></div>}
    </div>
    {!solo && <div className="pass-readings">
      {!lap && <span><small>Ball speed</small>{value(metrics.speed, 'm/s')}</span>}
      <span><small>{lap ? 'Turn' : 'Gate'} clearance</small>{value(metrics.clearance, 'm')}</span>
      {d1 && <span><small>Hip gap now</small>{value(gap, 'm')}</span>}
    </div>}
    {lap && <small>Tap a split to jump there. Times are from the start of the lap.</small>}
    <details>
      <summary>{lap ? 'Run details' : 'Pass details'}</summary>
      {lap ? <>
        <small><b>{solo ? 'Standing start · Separate recording, athlete only.' :
          rep.reference ? 'Trial run 11 · D1 run 10 from the same field trial.' : 'Trial run 11 · Reference unavailable.'}</b></small>
        <small>{solo ? 'Timing starts at the first movement of the ball. Gaps in the ball track are left blank.' :
          'Timing starts when the feed enters the box. Turn clearance is the space between the ball and the nearest cone.'}</small>
        <small>Go out through the middle gate, return through an outer gate and cross the center line in the box.</small>
      </> : <>
        <small><b>{!rep.manual ? 'Original pass 2 · Separate recording, athlete only.' :
          rep.reference ? 'Trial pass 3 · D1 pass 2 from the same field trial.' : 'Trial pass 3 · Reference unavailable.'}</b></small>
        <small>Time starts when the ball enters the box and stops when it passes through the gate.</small>
      </>}
      <table aria-label={lap ? 'Dribbling measurements' : 'Passing measurements'}>
        <thead><tr><th>Measurement</th><th>{lap ? 'This run' : 'This pass'}</th>
          {d1 && <><th>D1</th><th>Difference</th></>}</tr></thead>
        <tbody className={lap ? 'run-rows' : undefined}>
          {lap ? <>
            {splits.map(([key, name]) => metric(name, lap[key] - lap.start, d1?.lap && d1.lap[key] - d1.lap.start, 's'))}
            {metric('Touches · est.', lap.touches?.length, d1?.lap?.touches?.length, '')}
            {!solo && metric('Turn clearance', metrics.clearance, d1?.metrics.clearance, 'm')}
          </> : <>
            {metric('Box to gate', metrics.time, d1?.metrics.time, 's')}
            {metric('Entry to kick', metrics.control, d1?.metrics.control, 's')}
            {metric('Kick to gate', metrics.flight, d1?.metrics.flight, 's')}
            {metric('Ball speed', metrics.speed, d1?.metrics.speed, 'm/s')}
            {metric('Clearance', metrics.clearance, d1?.metrics.clearance, 'm')}
            <tr><th scope="row">Gate cleared</th><td>{rep.side}</td>{d1 && <><td>{d1.side}</td><td>—</td></>}</tr>
            {rep.manual && <tr><th scope="row">Touch to release (s)</th><td>{rep.manual}</td>
              {d1 && <><td>{d1.manual}</td><td>—</td></>}</tr>}
          </>}
        </tbody>
      </table>
      {d1 && <>
        <small>{lap ? 'D1 is the fastest eligible shortlisted run. Both runs return on the right and line up at box entry. D1 passed close to the inner cone.' :
          'D1 is the fastest eligible pass on a separate shortlist. Both replays line up at box entry.'}</small>
        <small>Difference = this {lap ? 'run' : 'pass'} − D1. Negative times are faster.</small>
        <small>The horizontal gap between the players’ hips averaged {value(d1.mean, 'm')} in the 0.4 s before and after entry.</small>
      </>}
      <small>{lap ? 'Times and touches are replay estimates. Fewer touches don’t necessarily mean better control.' :
        rep.manual ? 'First touch to release was timed by hand. Other values are estimates.' :
        'Kick timing is estimated. First touch was not reviewed.'}</small>
    </details>
  </div>;
}

function LapProgress({ lap, ghost, time, jump }: { lap: Lap; ghost?: Lap; time: number; jump: (mark: number) => void }) {
  return <>
    <div className="run-live">
      <span>Touches · est.</span><strong>{liveTouches(lap, time)}</strong>
      {ghost && <span className="run-reference">D1 {liveTouches(ghost, time)}</span>}
      <span>Lap {value(Math.max(0, Math.min(time, lap.finish) - lap.start), 's')}</span>
    </div>
    <div className="run-splits" role="group" aria-label="Jump to a split">
      {splits.map(([key, label]) => <button type="button" key={key} data-reached={time >= lap[key]} onClick={() => jump(lap[key])}>
        <small>{label}</small>≈ {value(lap[key] - lap.start, 's')}
      </button>)}
    </div>
  </>;
}
