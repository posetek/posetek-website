// Synthetic team plans in the generator's local shape. Invented names only: this repository is public.
import { VIDEO_PREFIX } from '../team-plan-pages.mjs';

export const KEY = 'a'.repeat(64);
export const ASK = 'Light ball mastery the day before each game · 30 min';
export const url = (id, token = '11111111-2222-3333-4444-555555555555') => `${VIDEO_PREFIX}3.4%2F${id}%2Fteaching_detail.mov?alt=media&token=${token}`;
export const catalog = () => ({
  'BM-001': { downloadUrl: url('BM-001'), contentType: 'video/quicktime', otherClips: { primaryDemo: { downloadUrl: url('BM-001', '99999999-2222-3333-4444-555555555555') } } },
  'BM-002': { downloadUrl: url('BM-002', '22222222-2222-3333-4444-555555555555'), contentType: 'video/mp4' },
  'BM-009': { downloadUrl: null, contentType: 'video/quicktime' },
});
const items = (note, personal) => [
  { drillId: 'BM-001', name: 'Toe Taps', dose: '2 × 45 s', note, hasVideo: true, sets: 2, category: 'soccer' },
  { drillId: 'BM-009', name: 'Inside Cut', dose: '1 × 6 each foot', note: personal || null, hasVideo: true },
  { drillId: 'BMA-504', name: 'Juggling', dose: '2 min', note: null, hasVideo: false },
  { drillId: 'BM-002', name: 'Draft Drill', dose: '1 × 5', note: null, hasVideo: true, draft: true },
];
function player(id, name, { said = [], focus = [], position = 'CM · alternate DM', fields = ['CM', 'DM'], listedOut = false, personal = null } = {}) {
  return {
    id, name, grade: 10, position: fields[0], altPosition: fields[1], role: null,
    inputs: [{ from: 'Coach', text: ASK }, { from: 'Coach', text: position }, ...said.map(text => ({ from: 'Player', text }))],
    focus,
    sessions: [
      { date: '2026-12-01', type: 'bm', title: 'Ball mastery', minutes: 30, context: listedOut ? 'Listed out · no goal needed' : 'Before @ Riverside 6:30',
        equipment: 'Ball · cones', serverMinutes: 31, trimmed: null, blocks: [{ name: 'Ball mastery', items: items('no bouncing', personal) }] },
      { date: '2026-12-05', type: 'strength', part: 'core', intent: 'Weekend core at home', title: 'Core', minutes: 10,
        context: 'Game Monday', equipment: 'No equipment', blocks: [{ name: 'Balance', items: [{ drillId: 'COR-026', name: 'Single-Leg Reach', dose: '2 × 8 each side', note: 'easy reach', hasVideo: false }] }] },
    ],
  };
}
const calendar = [
  { date: '2026-12-01', kind: 'train', label: 'Training 2:30-6:30', posetek: 'bm' },
  { date: '2026-12-02', kind: 'game', label: '@ Riverside 6:30', home: false, posetek: null },
  { date: '2026-12-03', kind: 'train', label: 'Training', assumed: true, posetek: ['recovery', 'bm'] },
  { date: '2026-12-05', kind: 'off', label: '', unknown: true, posetek: 'strength' },
];
export function local() {
  const varsity = {
    team: 'Varsity', month: '2026-12', ask: ASK, weeks: [{ start: '2026-11-30', type: 'Intensity' }], calendar,
    players: [
      player('avery-quinlan', 'Avery Quinlan', { focus: ['Passing', 'Settling'], position: 'CB', fields: ['CB', null] }),
      player('avery-quarry', 'Avery Quarry', { said: ['Strength: speed · Weakness: left foot first touch'], focus: ['Passing', 'Left foot'], personal: 'left foot first · +1 set left foot' }),
      player('celine-ramirez', 'Céline Ramírez', { said: ['Plays winger, striker'], focus: ['Settling', 'Calm under pressure'], position: 'No position listed', fields: ['W', 'CF'], listedOut: true }),
      player('dev-van-der-berg', 'Dev Van Der Berg', { position: 'AM · alternate DM · Practice player', fields: ['AM', 'DM'] }),
      player('max-oneil', "Max O'Neil", { focus: ['Passing'] }),
    ],
  };
  const jv = {
    team: 'JV', month: '2026-12', calendar: calendar.slice(0, 2),
    players: [
      player('jo-tamsin', 'Jo Tamsin', { position: 'GK', fields: ['GK', null], focus: ['Passing with feet'] }),
      player('kai-ortolan', 'Kai Ortolan', { said: ['Prefers 8 and 10 · Strength: passing, shooting'], position: 'CF', fields: ['CF', 'CM / AM'], focus: ['Finishing'] }),
      player('lee-marrow', 'Lee Marrow'),
    ],
  };
  return { varsity, jv };
}
