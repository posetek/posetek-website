import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { db } from '../../../../lib/firebase';
import { reportDate } from './stats-format';
import { isSegment, stationRep, stationTitles } from './station-results';
import type { Station, StationRep } from './station-results';
import { linkedEvent } from './technique-profile';
import TechniqueProfile from './TechniqueProfile';
import StationReplay from './StationReplay';
import './station-stats.css';

export async function loadStationResults(playerId: string) {
  if (!isSegment(playerId)) return [];
  const snapshot = await db.collection('players').doc(playerId).collection('reps')
    .where('stationType', 'in', ['technique', 'ballMastery']).get({ source: 'server' });
  return snapshot.docs.map(doc => stationRep(playerId, doc.id, doc.data()))
    .filter((row): row is StationRep => row !== null)
    .sort((a, b) => b.recordedAt - a.recordedAt || b.repNumber - a.repNumber);
}

type Props = {
  playerId: string | null;
  athleticResults: boolean;
  timeZone?: string;
  children: ReactNode;
  active?: boolean;
};

// Mounted under a player-specific key so switching athletes cannot render the
// preceding athlete's results while a new server read is pending.
export default function StationStats({ playerId, ...props }: Props) {
  const [rows, setRows] = useState<StationRep[]>([]);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(Boolean(playerId));
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!playerId) return;
    let current = true;
    loadStationResults(playerId).then(results => { if (current) setRows(results); })
      .catch(() => { if (current) setFailed(true); })
      .finally(() => { if (current) setPending(false); });
    return () => { current = false; };
  }, [playerId, retry]);
  if (pending && !props.athleticResults) return <p className="stats-caption" role="status">Loading test results…</p>;
  return <>
    {failed && <div className="stats-caption" role="status">Couldn’t load other stations.{' '}
      <button type="button" className="stats-text-button" onClick={() => { setPending(true); setFailed(false); setRetry(value => value + 1); }}>Try again</button>
    </div>}
    <StationPicker {...props} rows={rows} />
  </>;
}

export function StationPicker({ rows, athleticResults, timeZone, children, active }: Omit<Props, 'playerId'> & { rows: StationRep[] }) {
  const [picked, setPicked] = useState<Station | null>(null);
  const [fragment, setFragment] = useState(() => typeof window === 'undefined' ? '' : window.location.hash);
  useEffect(() => {
    const changed = () => { setFragment(window.location.hash); setPicked(null); };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const linked = linkedEvent(rows, fragment);
  const grouped = useMemo(() => ({
    technique: rows.filter(row => row.station === 'technique'),
    ballMastery: rows.filter(row => row.station === 'ballMastery'),
  }), [rows]);
  if (!rows.length) return children;
  const stations = (Object.keys(stationTitles) as Station[]).filter(key =>
    key === 'athleticPerformance' || rows.some(row => row.station === key));
  const selected = picked && stations.includes(picked) ? picked : linked ? 'technique' : athleticResults ? 'athleticPerformance' : rows[0].station;
  return <>
    <div className="station-tabs" role="group" aria-label="Testing station">
      {stations.map(key => <button key={key} type="button" aria-pressed={selected === key}
        onClick={() => setPicked(key)}>{stationTitles[key]}</button>)}
    </div>
    {selected === 'athleticPerformance' ? children :
      <StationResults key={selected + linked} linked={selected === 'technique' ? linked : null} active={active}
        rows={grouped[selected]} timeZone={timeZone} />}
  </>;
}

function StationResults({ rows, timeZone, active = true, linked }: {
  active?: boolean; linked: string | null; rows: StationRep[]; timeZone?: string;
}) {
  const [session, setSession] = useState(linked ?? rows[0].event);
  const [summary, setSummary] = useState(false);
  const [drill, setDrill] = useState<string | null>(null);
  const [rep, setRep] = useState<string | null>(null);
  const days = [...new Set(rows.map(row => row.event))];
  const attempts = rows.filter(row => row.event === session);
  const drills = new Map(attempts.map(row => [row.drill, row.drillTitle]));
  const currentDrill = drill && drills.has(drill) ? drill : attempts[0].drill;
  const reps = attempts.filter(row => row.drill === currentDrill).sort((a, b) => a.repNumber - b.repNumber);
  const item = reps.find(row => row.id === rep) ?? reps[0];
  const profile = attempts.find(row => row.profile)?.profile;
  const selector = days.length > 1 ? <label>Session<select aria-label="Session" value={session}
        onChange={event => { setSession(event.target.value); setRep(null); setSummary(false); }}>
        {days.map((day, index) => <option key={day} value={day}>{reportDate(rows.find(row => row.event === day)!.recordedAt, timeZone)} · {days.length - index}</option>)}
      </select></label> : <span className="stats-caption">Tested {reportDate(item.recordedAt, timeZone)}</span>;
  function openProfile() {
    if (!profile) return;
    setRep(item.id);
    setSummary(false);
    // The fragment is a slot label for the player already selected in Stats.
    window.history.replaceState(window.history.state, '', '#' + profile.slot);
  }
  if (profile && !summary) return <>
    <div className="station-selectors">
      {selector}
      <button className="stats-text-button" type="button" onClick={() => setSummary(true)}>
        {attempts.some(row => row.video) ? 'Rep details and camera' : 'Rep details'}
      </button>
    </div>
    {active && <TechniqueProfile key={profile.path + profile.generation} pointer={profile} rows={rows}
      selected={rep ? item.profile?.number : undefined}
      onSelect={attempt => { setDrill(attempt.drill); setRep(attempt.id); }} />}
  </>;
  return <section className="v4-card station-results" aria-label={stationTitles[item.station]}>
    {profile && <button className="stats-text-button" type="button" onClick={openProfile}>Open reviewed profile</button>}
    <div className="station-selectors">
      {selector}
      <label>Drill<select aria-label="Drill" value={currentDrill} onChange={event => { setDrill(event.target.value); setRep(null); }}>
        {[...drills].map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </select></label>
      <label>Rep<select aria-label="Rep" value={item.id} onChange={event => setRep(event.target.value)}>
        {reps.map(row => <option key={row.id} value={row.id}>Rep {row.repNumber}</option>)}
      </select></label>
    </div>
    <StationReplay key={item.id} item={item} active={active}>
      <dl className="station-metrics">{item.main.map(metric =>
        <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>)}</dl>
    </StationReplay>
    {item.details.length > 0 && <details key={'details-' + item.id} className="station-more">
      <summary>More details</summary>
      <dl>{item.details.map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>)}</dl>
    </details>}
    <p className="stats-caption">Recording estimates · Reviewed rep</p>
  </section>;
}
