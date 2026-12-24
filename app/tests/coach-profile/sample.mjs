// Synthetic motion only. No production player, recording or measurement is used.
export const players = [{ id: 'sample-one', name: 'Sam Rivera' }, { id: 'sample-two', name: 'Avery Brooks' }];
const drills = ['receivePass', 'receiveTurn', 'finishPass'];
const names = ['Pass', 'Dribble', 'Shot'];
const refs = [10002, 10010, 10018];
const slot = 'P1';
const event = 'winter';
const round = n => Math.round(n * 1000) / 1000;

function movement(drill, variant) {
  const turn = drill === 'Dribble', shot = drill === 'Shot';
  const duration = turn ? 3.2 + variant * .1 : 1.6;
  const release = .46 + variant * .05;
  const hit = .5 + release;
  const speed = (shot ? 21 : 13) - .55 * variant;
  const gateX = 1.25 - .06 * variant;
  const pose = [], points = [], motion = [];
  for (let i = 0; i <= Math.round(duration * 60); i++) {
    const t = i / 60, u = t / duration, elapsed = t - hit;
    const stride = Math.sin(t * Math.PI * 3.75);
    const kick = Math.exp(-(((elapsed - .065) / .14) ** 2)) - .85 * Math.exp(-(((elapsed + .18) / .12) ** 2));
    const x = turn ? .9 * Math.sin(2 * Math.PI * u) : -.1;
    const y = turn ? 4 * Math.sin(Math.PI * u) : Math.min(.32, .75 * elapsed);
    const z = .89 + .04 * Math.cos(t * Math.PI * 7.5);
    const joints = [[x, y + .14, z + .75]];
    // Mirrored landmark pairs, in the station reader's joint order.
    for (const pair of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'heel', 'toe']) {
      for (const side of [-1, 1]) {
        const leg = turn ? stride * side : side === 1 ? kick : -.1;
        const arm = turn ? -stride * side : -kick * side;
        const foot = [x + .14 * side, y + .52 * leg, .08 + .25 * leg ** 2];
        const joint = {
          shoulder: [x + .2 * side, y + .09, z + .52],
          elbow: [x + .31 * side, y + .2 * arm, z + .29],
          wrist: [x + .4 * side, y + .19 + .29 * arm, z + .15],
          hip: [x + .12 * side, y, z],
          knee: [x + .14 * side, y + .11 + .22 * leg, .47 + .1 * leg ** 2],
          ankle: foot, heel: [foot[0], foot[1] - .08, foot[2] - .03],
          toe: [foot[0], foot[1] + .16, foot[2] - .025],
        }[pair];
        joints.push(joint.map(round));
      }
    }
    const travel = Math.max(0, elapsed) * speed;
    const ball = turn ? [x + .2 * stride, y + .44, .11] : [
      .18 + travel * (gateX - .18) / 6, .44 + travel + Math.max(0, .5 - t) * 4,
      shot ? .11 + Math.max(0, 4.9 * elapsed * (.93 - elapsed)) : .11,
    ];
    pose.push([t, joints, 0]);
    points.push([t, 0, ...ball.map(round), 0]);
    motion.push([x, y, z, 9, 11, 30, 38, 14, 15, 2.9 - variant * .1]);
  }
  const touchTimes = turn ? [.25,.8,1.35,1.9,2.45,3] : [.5, hit];
  const touches = touchTimes.map((t, i) => ({ t, d: 32 + i, ball: points[Math.round(t * 60)].slice(2,5),
    event: turn || !i ? 'Touch' : 'Strike' }));
  return {
    pose, points, motion, touches, touchTimes, touchCount: touches.length,
    waypoints: touchTimes.map((t, i) => ['T' + (i + 1), t]),
    drill, duration, focus: turn ? 1 : hit, anchor: turn ? 0 : hit, mark: turn ? 'Start' : 'Strike',
    clipStart: 0, clipEnd: pose.length - 1, capture: 'Sample session', goal: [[-1.8,8,0],[1.8,8,0],[1.8,8,2],[-1.8,8,2]],
    stats: [91, 2.9 - variant * .1, 9,11,30,38,14,15],
    ballQA: { pct: 100, paired: 100, max: 0, holes: [] }, poseQA: { pct: 100, max: 0 },
    result: turn ? 'Complete' : shot ? 'Goal' : 'Gate', gateX, release, speed, lap: duration,
    strikeLeg: 'right', route: turn ? { best: 8, actual: 8.4 + .2 * variant, score: 95 - 2 * variant,
      line: pose.filter((_, i) => i % 5 === 0).map(([, joints]) => [...joints[7].slice(0,2), 0]) } : null,
  };
}

export function session(player) {
  const reps = names.flatMap((drill, d) => [1, 2].map(n => ({
    ...movement(drill, n + 2 * players.indexOf(player)), rep: d * 2 + n,
    name: String(n), note: drill + ' · Rep ' + n, slot, ref: refs[d], sourceTakeId: 'take' + (d * 2 + n),
  })));
  return { format: 'technique-review-v1', roster: [{ name: player.name, slot, group: 'Sample', ids: reps.map(r => r.rep) }],
    cameraFiles: [], phases: [], reps: [...reps, ...names.map((drill, i) => ({
      ...movement(drill, 0), rep: refs[i], ref: refs[i],
    }))] };
}

export const files = new Map();
async function store(path, object) {
  const bytes = new TextEncoder().encode(JSON.stringify(object));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const sha256 = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  files.set(path, { bytes, sha256 });
  return sha256;
}

export async function documents(player) {
  const raw = session(player);
  const profileStoragePath = player.id + '/station-results/' + event + '/profile.v1.json';
  const profileSha256 = await store(profileStoragePath, raw);
  return Promise.all(raw.reps.filter(r => r.slot).map(async r => {
    const id = 'rep' + r.rep, drillType = drills[names.indexOf(r.drill)];
    const sessionId = 'testing_' + event + '_technique_' + drillType;
    const replayStoragePath = player.id + '/station-results/' + sessionId + '/' + id + '/replay.v1.json';
    const replaySha256 = await store(replayStoragePath, {
      schemaVersion: 1, drillType, sourceTakeId: r.sourceTakeId, window: [0, r.duration],
      pose: r.pose.map(([t, joints]) => ({ t, joints })),
      points: r.points.map(([t, , x, y, z]) => ({ t, position: [x, y, z], observed: true })),
      motion: r.motion.map((m, index) => ({ t: index / 60, speed: m[9] })), touches: r.touches, phases: [],
    });
    return { id, data: () => ({
      stationSchemaVersion: 1, stationType: 'technique', stationId: 'technique', testingEventId: event,
      algorithmVersion: 'technique-v1', reviewStatus: 'reviewed', resultsValid: true, processingStatus: 'completed',
      playerDocId: player.id, sessionId, drillType, sourceTakeId: r.sourceTakeId,
      repNumber: (r.rep - 1) % 2 + 1, recordedAt: { seconds: Date.UTC(2026, 11, 1, 16) / 1000 },
      profileSlot: slot, profileRepNumber: r.rep, profileStoragePath, profileSha256, profileGeneration: '1',
      replayStoragePath, replaySha256, firstTouchToPassS: r.release, passSpeedMps: r.speed, gateHit: true,
      gateCrossingXM: r.gateX, passAccuracyPct: 100 - Math.abs(1.25 - r.gateX) * 80,
      shotSpeedMps: r.speed, isGoal: true, courseTimeS: r.duration, dribbleSpeedMps: r.stats[1],
      pathEfficiencyPct: r.route?.score, touchCount: r.touchCount,
    }) };
  }));
}
