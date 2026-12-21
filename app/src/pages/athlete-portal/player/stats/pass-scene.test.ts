import { describe, expect, it } from 'vitest';
import { parsePass, passFrame } from './pass-scene';

const row = {
  id: 2, drill: 'Pass', stats: { zoneSeconds: 1.83226, speed: 9.34948 },
  cross: { position: [1.21,4,.11], label: 'Right gate', margin: .35094 },
  stamps: [[41,1,.2,0],[45,5,.21,.01],[49,9,.22,.02]], audit: 1,
  pose: [[.2, Array(51).fill(500), 0, null, 0, []], [.22, Array(51).fill(1000), 0, null, 0, []]],
  ball: [[.2,0,[0,0,.11],'paired','roll',1,0],[.22,0,[1,1,.11],'paired','roll',1,0]],
};

describe('Technique Lab sample pass', () => {
  it('uses camera A timestamps, converts joints once and keeps ball and gate in meters', () => {
    const pass = parsePass(JSON.stringify(row))!;
    expect(pass).toMatchObject({ time: '1.83 s', speed: '9.35 m/s', side: 'Right gate', clearance: '0.35 m' });
    const middle = passFrame(pass.track!, pass.track!.audit);
    expect(middle.joints![7][0]).toBeCloseTo(.75);
    expect(middle.position![0]).toBeCloseTo(.5);
    expect(middle.position![2]).toBe(.11);
    expect(pass.track!.gate).toEqual(row.cross.position);
  });

  it('hides the ball across breaks while retaining the score and valid endpoints', () => {
    const track = parsePass(JSON.stringify(row))!.track!;
    track.ball[1].gap = true;
    expect(passFrame(track, 1).position).toBeNull();
    expect(passFrame(track, 2).position).toEqual([1,1,.11]);
    track.ball[1].gap = false;
    track.ball[1].segment++;
    expect(passFrame(track, 1).position).toBeNull();
    track.ball[1].segment--;
    track.ball[1].t = .4;
    expect(passFrame(track, 1).position).toBeNull();
  });

  it('preserves results without tracks and rejects unrelated sessions', () => {
    expect(parsePass(JSON.stringify({ ...row, ball: [], stats: { speed: 0 } })))
      .toMatchObject({ time: '—', speed: '0.00 m/s', track: null });
    expect(parsePass(JSON.stringify({ ...row, id: 3 }))).toBeNull();
    expect(parsePass(JSON.stringify({ rep: 2, drill: 'Pass', value: .99 }))).toBeNull();
  });
});
