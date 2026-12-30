import type { TechniqueRow } from './reviewed-technique';

export type Peer = {
  label: string; unit: string;
  team?: number; teamCount?: number; band?: number; bandCount?: number; group?: string;
};

const trials = new Map([[10002, 'Pass'], [10010, 'Dribble'], [10018, 'Shot']]);
const names = { passing: 'Pass', dribbling: 'Dribble', shooting: 'Shot' };
const metrics = {
  passing: [['release', 'Touch to pass', 's'], ['vpass', 'Ball speed', 'm/s'], ['pass', 'Accuracy', '%']],
  dribbling: [['dribbleSpeed', 'Dribble speed', 'm/s'], ['count', 'Touches', ''], ['lap', 'Course time', 's'],
    ['eff', 'Path efficiency', '%'], ['gap', 'Touch distance', 'cm']],
  shooting: [['vshot', 'Shot speed', 'm/s'], ['shot', 'Goal rate', '%']],
};
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

type ProfileRep = Record<string, unknown>;
export type AttemptProfile = { attempt: ProfileRep; trial: ProfileRep; peers: Peer[] };

// A visual preview requires an explicit link to the approved trial. An
// unlinked drill-level benchmark alone is not enough to pair two recordings.
export function linkedTrial(drill: TechniqueRow['drill'], { attempt, trial }: AttemptProfile) {
  return drill !== 'mastery' && attempt.drill === names[drill] && trial.drill === attempt.drill &&
    typeof trial.rep === 'number' && trials.get(trial.rep) === trial.drill && attempt.ref === trial.rep &&
    trial.slot == null && !('sourceTakeId' in trial) && !('playerDocId' in trial) && !('name' in trial);
}

// Each private event bundle must contain exactly the selected player's reviewed takes and the three trials.
export function profileForAttempt(raw: unknown, row: TechniqueRow, rows: TechniqueRow[]): AttemptProfile | undefined {
  const pointer = row.profile;
  if (!pointer || row.drill === 'mastery' || !object(raw) || Object.keys(raw).length !== 5 ||
      raw.format !== 'technique-review-v1' || !Array.isArray(raw.cameraFiles) || raw.cameraFiles.length ||
      !Array.isArray(raw.phases) || !Array.isArray(raw.reps) || !Array.isArray(raw.roster) || raw.roster.length !== 1) return;
  const owner: unknown = raw.roster[0];
  if (!object(owner) || owner.slot !== pointer.slot || typeof owner.name !== 'string' || owner.demo || owner.pending ||
      typeof owner.group !== 'string' || !Array.isArray(owner.ids) || owner.ids.length > 500) return;
  const attempts = new Map<number, TechniqueRow>();
  for (const item of rows) {
    if (item.event !== row.event || item.drill === 'mastery') continue;
    const p = item.profile;
    if (!p || item.player !== row.player || p.path !== pointer.path || p.slot !== pointer.slot ||
        p.generation !== pointer.generation || p.sha256 !== pointer.sha256 ||
        attempts.has(p.number) || trials.has(p.number)) return;
    attempts.set(p.number, item);
  }
  if (attempts.get(pointer.number) !== row || owner.ids.length !== attempts.size ||
      new Set(owner.ids).size !== attempts.size || !owner.ids.every(id => attempts.has(id)) ||
      raw.reps.length !== attempts.size + trials.size) return;
  const seen = new Set<number>();
  let attempt: ProfileRep | undefined, reference: ProfileRep | undefined;
  for (const rep of raw.reps) {
    if (!object(rep) || typeof rep.rep !== 'number' || seen.has(rep.rep)) return;
    if (rep.ref != null && (typeof rep.ref !== 'number' || trials.get(rep.ref) !== rep.drill)) return;
    seen.add(rep.rep);
    const trial = trials.get(rep.rep);
    if (trial) {
      if (trial === names[row.drill]) reference = rep;
      if (trial !== rep.drill || rep.slot != null || 'sourceTakeId' in rep || 'playerDocId' in rep || 'name' in rep ||
          (rep.rep === 10010 && !object(rep.route))) return;
    } else {
      const item = attempts.get(rep.rep);
      if (!item || item.drill === 'mastery' || rep.slot !== pointer.slot ||
          rep.sourceTakeId !== item.take || rep.drill !== names[item.drill]) return;
      if (item === row) attempt = rep;
    }
  }
  if (!attempt || !reference || !raw.phases.every(p => object(p) && typeof p.n === 'number' && seen.has(p.n))) return;
  return { attempt, trial: reference, peers: peerMedians(attempt.peerMedians, row.drill, owner.group, owner.banded !== false) };
}

function peerMedians(medians: unknown, drill: keyof typeof metrics, group: string, banded: boolean): Peer[] {
  if (!object(medians)) return [];
  // An event can cover multiple teams. Only an explicitly scoped aggregate represents a team.
  const team = medians.allScope === 'team' ? medians.all : undefined;
  const band = /\d/.test(group) && !/unknown/i.test(group) && banded ? medians.band : undefined;
  return metrics[drill].flatMap(([key, label, unit]) => {
    function pair(cohort: unknown) {
      const values = object(cohort) && cohort[key];
      if (!Array.isArray(values) || values.length !== 2) return;
      const [value, count] = values;
      if (!Number.isSafeInteger(count) || count < 3 || !Number.isFinite(value) || value < 0) return;
      const display = key === 'shot' ? value * 100 : value;
      if (unit === '%' && display > 100) return;
      return { display, count };
    }
    const a = pair(team), b = pair(band);
    return a || b ? [{ label, unit, team: a?.display, teamCount: a?.count,
      band: b?.display, bandCount: b?.count, group: b ? group : undefined }] : [];
  });
}
