import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium, devices, webkit } from '../app/node_modules/playwright/index.mjs';
import { createServer } from '../app/node_modules/vite/dist/node/index.js';

const app = fileURLToPath(new URL('../app', import.meta.url));
const vite = await createServer({ root: app, server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
await vite.listen();
const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
const signIn = await vite.transformIndexHtml('/player-signin.html', `<!doctype html><html><body><div id="root"></div><script type="module">
  import { createElement } from 'react';
  import { createRoot } from 'react-dom/client';
  import PlayerSignInRoot from '/src/astro/PlayerSignInRoot.tsx';
  createRoot(document.getElementById('root')).render(createElement(PlayerSignInRoot));
</script></body></html>`);
const playerId = 'synthetic-journey-player';
const ownerUid = 'synthetic-journey-actor';
const focusBoundary = await vite.transformIndexHtml('/__focus-boundary.html', `<!doctype html><html><body>
  <input aria-label="First control"><input aria-label="Second control"><script type="module">
  import { browserEngagementEnvironment } from '/src/lib/insight-usage/browser.ts';
  const environment = browserEngagementEnvironment(() => 'synthetic-focus-owner');
  window.fixtureFocusChanges = []; window.fixtureInputs = 0;
  const stops = ['focus', 'blur'].map(name => environment.on(name, () => window.fixtureFocusChanges.push(name)));
  stops.push(environment.on('keydown', () => window.fixtureInputs++));
  window.fixtureStopFocus = () => stops.forEach(stop => stop());
</script></body></html>`);
const planOutcome = await vite.transformIndexHtml('/__plan-outcome.html', `<!doctype html><html><body><div id="root"></div><script type="module">
  import { createElement, useState } from 'react';
  import { createRoot } from 'react-dom/client';
  import ProgramIntake from '/src/pages/athlete-portal/player/ProgramIntake.tsx';
  import { usePlayerJourney } from '/src/lib/player-journey/use-player-journey.ts';
  localStorage.setItem('posetek:plan-job:${ownerUid}:${playerId}', 'synthetic-plan-job');
  function Fixture() {
    const [observe,setObserve]=useState(false);
    const tracker = usePlayerJourney({ownerUid:'${ownerUid}',access:'athlete',playerId:'${playerId}',page:'plan',search:''});
    return createElement('div',null,createElement('button',{onClick:()=>setObserve(true)},'Observe plan job'),observe&&createElement(ProgramIntake,{playerId:'${playerId}',athlete:{},statsProfile:{},preview:false,access:'athlete',onReady:()=>{window.fixturePlanReady=true;tracker.signOut();},onBack:()=>{}}),createElement('button',{onClick:tracker.signOut},'Flush fixture activity'));
  }
  createRoot(document.getElementById('root')).render(createElement(Fixture));
</script></body></html>`);

const firebase = `
import { appliedSoccerLabsId } from '/src/pages/landing/player-app-store.ts';
const playerId = ${JSON.stringify(playerId)}, uid = ${JSON.stringify(ownerUid)};
const organizationId = sessionStorage.getItem('fixture-asl') ? appliedSoccerLabsId : 'test-club';
const player = {firstName:'Synthetic', lastName:'Athlete', authenticationUID:uid, userUID:uid, organizationId, teamId:'test-team'};
const user = {uid,email:'journey@example.test',sendEmailVerification:async()=>{},reload:async()=>{},getIdTokenResult:async()=>({claims:{email:'journey@example.test'}})};
const listeners = new Set();
export const auth = {
  currentUser: sessionStorage.getItem('fixture-auth') ? user : null,
  onAuthStateChanged(fn) { listeners.add(fn); queueMicrotask(()=>{ if(listeners.has(fn)) fn(auth.currentUser); }); return ()=>listeners.delete(fn); },
  async signInWithEmailAndPassword() { sessionStorage.setItem('fixture-auth','1'); auth.currentUser=user; listeners.forEach(fn=>fn(user)); return {user}; },
  async createUserWithEmailAndPassword() { return auth.signInWithEmailAndPassword(); },
  async signOut() { sessionStorage.removeItem('fixture-auth'); auth.currentUser=null; listeners.forEach(fn=>fn(null)); },
  async setPersistence() {},
};
const playerDoc = {id:playerId,exists:true,data:()=>player};
const empty = {docs:[],empty:true};
function collection(path) {
  const query = {
    where(){return query}, limit(){return query}, orderBy(){return query},
    get: async()=>path==='players' ? {docs:[playerDoc],empty:false} : empty,
    onSnapshot(){return ()=>{}},
    doc(id) {
      const snapshot = path==='players' && id===playerId ? playerDoc : {id,exists:false,data:()=>undefined};
      return {id,get:async options=>{
        if (path==='players' && options?.source==='server' && location.pathname==='/signin' && sessionStorage.getItem('fixture-asl')==='fallback')
          throw new Error('Temporary post-signup read failure');
        return snapshot;
      },update:async()=>{},collection:name=>collection(path+'/'+id+'/'+name),onSnapshot(listener){
        if(path==='llmJobs') { window.fixtureResolvePlan=job=>listener({data:()=>job}); return ()=>{window.fixtureResolvePlan=undefined}; }
        return ()=>{};
      }};
    },
  };
  return query;
}
export const db = {collection,doc:path=>collection('').doc(path)};
export const storage = {ref:()=>({listAll:async()=>({items:[],prefixes:[]})})};
window.fixtureCalls = [];
export const cloud = {httpsCallable:name=>async input=>{
  if(name==='validatePlayerSignupInvitation') return {data:{valid:true}};
  if(name==='redeemPlayerSignupCode') return {data:{playerId}};
  if(name==='getClubContext') return {data:{role:'player',organization:{id:organizationId,name:'Synthetic Club',schemaVersion:2},organizations:[],teams:[],players:[{id:playerId}]}};
  if(name==='getAthleteTestReport' && organizationId===appliedSoccerLabsId) return {data:{version:1,report:null}};
  if(name==='getAthleteTestReport') return {data:{version:1,report:{
    playerId, kind:'individual', testDateMillis:1793472000000,
    metrics:[{id:'sprint',label:'Sprint',status:'measured',result:'2.07 s'}],
  }}};
  if(name==='getAthleteEffectiveResults') return {data:{reps:[]}};
  if(name.startsWith('record')) {
    window.fixtureCalls.push({name,input});
    if(window.fixtureJourneyOutage && name==='recordPlayerJourney') throw {code:'functions/unavailable'};
    return {data:{accepted:true}};
  }
  return {data:{}};
}};
export default {auth:Object.assign(()=>auth,{Auth:{Persistence:{LOCAL:'local',SESSION:'session'}}}),firestore:{FieldValue:{serverTimestamp:()=>0}}};`;

// The middle pass has both views. Only the older run needs the native video player.
const stations = `
window.fixtureClips = [];
export const stationSource = player => ({
  watchResults(show) {
    const video = { generation: '1', mime: 'video/mp4' }, replay = { generation: '1' };
    const attempt = (drill, number, scores) => ({
      player, drill, number, id: drill + number, event: 'synthetic', recordedAt: 1793472000000 + number,
      video: null, replay: null, hit: null, ...scores,
    });
    show([
      attempt('passing', 3, { accuracy: 80 }),
      attempt('passing', 2, { accuracy: 90, interval: .86, speed: 12.1, replay, video }),
      attempt('passing', 1, { accuracy: 70 }),
      attempt('dribbling', 2, { courseTime: 6.1, dribbleStart: 'fed', speed: 2.2, touchCount: 8, replay }),
      attempt('dribbling', 1, { courseTime: 6.3, dribbleStart: 'fed', video }),
      attempt('shooting', 2, { speed: 19.5, isGoal: true, accuracy: 82, replay }),
      attempt('shooting', 1, { speed: 18.5, isGoal: false }),
      attempt('mastery', 1, { mastery: { code: 'BM-001', title: 'Toe Taps', count: 64, unit: 'touches', seconds: 30, rate: 64 / 30 } }),
    ]);
    return () => {};
  },
  async camera(row) {
    window.fixtureClips.push(row.id);
    if (row.drill === 'dribbling' && window.fixtureClips.filter(id => id === row.id).length === 1)
      throw new Error('Temporary recording failure');
    return (await fetch('/src/pages/admin/fixtures/jump-review-synthetic.mp4')).blob();
  },
});
export async function loadAttempt(_source, row) {
  const times = Array.from({ length: 31 }, (_, frame) => frame / 20);
  const joints = [[0,.08,1.68],[-.2,0,1.44],[.2,0,1.44],[-.34,-.1,1.19],[.34,.15,1.23],
    [-.44,.03,1.02],[.36,.37,1.32],[-.13,0,.92],[.13,0,.92],[-.16,.15,.48],[.17,-.05,.49],
    [-.15,.1,.08],[.2,-.21,.17],[-.15,.05,.04],[.2,-.26,.13],[-.15,.3,.04],[.2,-.02,.08]];
  const pose = times.map(t => ({ t, segment: 0, joints: joints.map(([x,y,z], i) =>
    [x, y + t + (i > 8 ? (i % 2 ? .18 : -.18) * Math.sin(t * 6) : 0), z]) }));
  const ball = times.map(t => ({ t, segment: 0, point: [.24, .38 + t * 1.5, .11], observed: true }));
  const track = { times, audit: 0, pose, ball, shooting: row.drill === 'shooting' };
  if (row.drill === 'dribbling') track.run = { start: 0, finish: 1.5, motion: [], touches: [.2, .8] };
  return { peers: [], rep: { title: 'Solo replay', track, metrics: {} } };
}`;

async function install(context) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/src/lib/firebase.ts') return route.fulfill({ contentType: 'text/javascript', body: firebase });
    // These two readers use modular Firebase, outside the compat fixture above.
    if (url.pathname === '/src/pages/athlete-portal/player/stats/station-source.ts') {
      return route.fulfill({ contentType: 'text/javascript', body: stations });
    }
    if (url.pathname === '/src/pages/athlete-portal/player/stats/training-ready.ts') {
      return route.fulfill({ contentType: 'text/javascript', body: 'export function watchTraining(_id, show) { show(null); return () => {}; }' });
    }
    if (url.pathname === '/player-signin.html' || url.pathname === '/signin') return route.fulfill({ contentType: 'text/html', body: signIn });
    if (url.pathname === '/__focus-boundary.html') return route.fulfill({ contentType: 'text/html', body: focusBoundary });
    if (url.pathname === '/__plan-outcome.html') return route.fulfill({ contentType: 'text/html', body: planOutcome });
    return route.continue();
  });
}

async function checkTechniqueRecordings(page, touch) {
  const lab = page.getByRole('region', { name: 'Technique Lab' });
  const tabs = page.getByRole('group', { name: 'Results', exact: true });
  const press = button => touch ? button.tap() : button.click();
  const button = name => page.getByRole('button', { name, exact: true });
  const h264 = await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.64001e"'));
  const requests = [];
  await lab.waitFor();
  assert.deepEqual(await tabs.getByRole('button').allTextContents(), ['Overview', 'Technique Lab', 'Ball Mastery']);
  const athletic = page.getByRole('region', { name: 'Athletic Performance' });
  assert.equal(await athletic.locator('header h2').innerText(), 'Athletic Performance');
  assert.equal(await page.locator('.stats-benchmarks').count(), 0, 'Skip empty benchmarks even with a test score');
  assert.equal(await lab.evaluate(el => el.nextElementSibling?.getAttribute('aria-label')), 'Athletic Performance');
  const labBox = await lab.boundingBox();
  assert.ok((await athletic.boundingBox()).y >= labBox.y + labBox.height, 'Athletic results below Technique Lab');
  await press(tabs.getByRole('button', { name: 'Ball Mastery' }));
  await page.getByRole('heading', { name: 'Toe Taps' }).waitFor();
  await press(button('Overview'));

  const slider = page.getByRole('slider', { name: 'Replay position' });
  const view = page.getByRole('combobox', { name: 'Replay view' });
  for (const [drill, attempt, score] of [
    ['Passing', 'pass', '12.10'], ['Dribbling', 'run', '6.10'], ['Shooting', 'shot', '19.50'],
  ]) {
    await tabs.getByRole('button', { name: 'Overview', pressed: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.fixtureClips), requests, 'Overview must not fetch recordings');
    await press(lab.getByRole('button', { name: new RegExp(drill) }));
    await tabs.getByRole('button', { name: 'Technique Lab', pressed: true }).waitFor();
    const canvas = page.getByRole('img', { name: `3D ${drill.toLowerCase()} replay. Drag or use arrow keys to rotate.` });
    await canvas.waitFor();
    const picker = page.getByLabel('Choose a ' + attempt);
    assert.equal(await picker.inputValue(), drill.toLowerCase() + '2');
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.equal(await page.getByRole('button', { name: /Solo replay|Watch recording|Compare with D1/ }).count(), 0);
    assert.ok((await page.locator('.pass-breakdown').innerText()).includes(score));
    assert.ok(await canvas.evaluate(element => {
      const bottom = element.getBoundingClientRect().bottom;
      return ['.pass-breakdown', '.session-readings'].every(selector => document.querySelector(selector)?.getBoundingClientRect().top >= bottom - 1);
    }), drill + ' wireframe above attempt and session results');
    await page.waitForFunction(() => Number(document.querySelector('input[aria-label="Replay position"]')?.value) > 0);
    if (drill === 'Passing') {
      // Opening the attempt plays once and stops on the last frame.
      await button('Play pose playback').waitFor();
      assert.equal(await slider.inputValue(), await slider.getAttribute('max'));
      await press(button('Play pose playback'));
    }
    await press(button('Pause pose playback'));
    await slider.fill('5');
    await press(button('Next frame'));
    assert.equal(await slider.inputValue(), '6');
    await press(button('Previous frame'));
    assert.equal(await slider.inputValue(), '5');
    assert.deepEqual(await page.evaluate(() => window.fixtureClips), requests, 'A wireframe must not fetch camera footage');

    if (drill === 'Passing') {
      assert.equal(await view.inputValue(), 'wireframe');
      await view.selectOption('camera');
      requests.push('passing2');
      await page.waitForFunction(() => window.fixtureClips.includes('passing2'));
      if (h264) {
        await page.locator('video[playsinline][aria-label="Pass recording"]').waitFor();
        await view.selectOption('wireframe');
        await canvas.waitFor();
      }
      await picker.selectOption('passing1');
      await page.getByText('No replay available for this pass.').waitFor();
      assert.equal(await canvas.count(), 0);
    } else if (drill === 'Dribbling') {
      await picker.selectOption('dribbling1');
      await press(page.getByRole('button', { name: /Recording unavailable.*Retry/i }));
      requests.push('dribbling1', 'dribbling1');
      await page.waitForFunction(() => window.fixtureClips.filter(id => id === 'dribbling1').length === 2);
      if (h264) {
        const video = page.locator('video[controls][playsinline][aria-label="Run recording"][src^="blob:"]');
        await video.waitFor();
        assert.equal(await video.evaluate(async clip => {
          clip.muted = true;
          await clip.play();
          clip.pause();
          return clip.videoWidth;
        }), 480);
      } else {
        // A build without H.264 must still show the scores and allow a retry.
        await page.getByRole('button', { name: /Recording unavailable/ }).waitFor();
        await page.locator('.reviewed-attempt .reviewed-readings').waitFor();
      }
    } else assert.equal(await view.count(), 0);
    assert.deepEqual(await page.evaluate(() => window.fixtureClips), requests);
    await press(button('Overview'));
    await lab.waitFor();
    assert.equal(await page.locator('.reviewed-attempt').count(), 0);
  }

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await press(lab.getByRole('button', { name: /Shooting/ }));
  await button('Play pose playback').waitFor();
  assert.equal(await slider.inputValue(), '0');
  await press(button('Overview'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await press(athletic.getByRole('button', { name: /Sprint/ }));
  await page.locator('.stats-score-card[data-metric="sprint"][aria-pressed="true"]').waitFor();
  await tabs.getByRole('button', { name: 'Overview', pressed: true }).waitFor();
}

async function checkPlayerSignup(browser, options, asl) {
  const page = await browser.newPage({ ...options, serviceWorkers: 'block' });
  try {
    await install(page.context());
    if (asl) await page.addInitScript(mode => sessionStorage.setItem('fixture-asl', mode), asl);
    await page.goto(origin + '/signin#playerCode=DEMO123');
    await page.locator('#playerEmail').fill('journey@example.test');
    await page.locator('#playerPassword').fill('SyntheticFixturePassword');
    await page.locator('#playerConfirmPassword').fill('SyntheticFixturePassword');
    await page.locator('#playerCodeSubmit').click();
    if (!asl) return await page.getByRole('region', { name: 'Get the PoseTek app' }).waitFor();
    if (asl === 'fallback') await page.getByRole('button', { name: 'Continue on the web' }).click();
    const lab = page.getByRole('region', { name: 'Technique Lab' });
    await lab.waitFor();
    assert.equal(new URL(page.url()).searchParams.get('player'), playerId);
    assert.equal(new URL(page.url()).searchParams.get('view'), 'stats');
    const dialog = page.getByRole('dialog', { name: 'Get the PoseTek app' });
    const dock = page.getByRole('navigation', { name: 'Player tabs' });
    const tab = name => dock.getByRole('link', { name, exact: true }).click();
    assert.equal(await page.getByRole('heading', { name: 'Athletic Performance' }).count(), 0);
    assert.equal(await page.locator('.stats-benchmarks').count(), 0);
    if (asl === 'fallback') {
      await tab('Coach');
      assert.equal(await dialog.count(), 0, 'The sign-in offer already ran for this player');
      return await page.waitForURL(/view=coach/);
    }
    if (options.hasTouch) {
      await page.getByText('More on the web', { exact: true }).click();
      await page.getByRole('button', { name: /Ask the AI Coach/ }).click();
    } else {
      await lab.getByRole('button', { name: /Passing/ }).click();
      await page.getByLabel('Choose a pass').waitFor();
      assert.equal(await dialog.count(), 0);
      await tab('Home');
    }
    await dialog.waitFor();
    assert.equal(await dialog.getByRole('link').getAttribute('href'), 'https://apps.apple.com/app/id6744976472');
    assert.equal(new URL(page.url()).searchParams.get('view'), 'stats');
    if (options.hasTouch) {
      await dialog.getByText('Continue on the web').click();
      await page.waitForURL(/view=coach/);
    } else {
      await dialog.getByRole('button', { name: 'Close' }).click();
      await page.getByLabel('Choose a pass').waitFor();
    }
    for (const name of ['Home', 'Coach', 'Workouts', 'Stats']) {
      await tab(name);
      await page.waitForURL(new RegExp('view=' + name.toLowerCase()));
      assert.equal(await dialog.count(), 0);
    }
    await page.reload();
    await lab.waitFor();
    await tab('Coach');
    await page.waitForURL(/view=coach/);
    assert.equal(await dialog.count(), 0);
  } finally { await page.close(); }
}

async function checkFocusBoundary(browser, options) {
  const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
  try {
    await install(context);
    const page = await context.newPage();
    await page.goto(`${origin}/__focus-boundary.html`);
    await page.waitForFunction(() => typeof window.fixtureStopFocus === 'function');
    await page.getByRole('textbox', { name: 'First control' }).focus();
    await page.keyboard.press('Tab');
    await page.getByRole('textbox', { name: 'Second control' }).focus();
    assert.equal(await page.evaluate(() => window.fixtureInputs), 1, 'Keyboard activity remains observed.');
    assert.deepEqual(await page.evaluate(() => window.fixtureFocusChanges), [], 'Moving focus between controls must not flush page-foreground batches.');
    await page.evaluate(() => {
      window.dispatchEvent(new FocusEvent('blur'));
      window.dispatchEvent(new FocusEvent('focus'));
    });
    assert.deepEqual(await page.evaluate(() => window.fixtureFocusChanges), ['blur', 'focus'], 'Window foreground transitions remain observed.');
    await page.evaluate(() => {
      window.fixtureStopFocus();
      window.dispatchEvent(new FocusEvent('blur'));
      window.dispatchEvent(new FocusEvent('focus'));
    });
    assert.deepEqual(await page.evaluate(() => window.fixtureFocusChanges), ['blur', 'focus'], 'Disposal removes foreground listeners.');
  } finally { await context.close(); }
}

async function checkPlanOutcome(browser, options, completed) {
  // A previously closed tab can recover its bounded queue ahead of this test's
  // visit. Isolate each case and wait for the terminal batch from its own visit.
  const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
  try {
    await context.addInitScript(() => sessionStorage.setItem('fixture-auth', '1'));
    await install(context);
    const page = await context.newPage();
    await page.goto(`${origin}/__plan-outcome.html`);
    const session = await page.waitForFunction(() => window.fixtureCalls?.find(call => call.name === 'recordPlayerJourney'
      && call.input.events.some(event => event.kind === 'page_view' && event.page === 'plan'))?.input.sessionId);
    const sessionId = await session.jsonValue();
    await page.getByRole('button', { name: 'Observe plan job' }).click();
    await page.waitForFunction(() => typeof window.fixtureResolvePlan === 'function');
    await page.evaluate(() => window.fixtureResolvePlan({ status: 'running' }));
    await page.getByRole('heading', { name: 'Building your plan…' }).waitFor();
    await page.evaluate(success => window.fixtureResolvePlan(success
      ? { status: 'complete', result: { planId: 'synthetic-created-plan' } }
      : { status: 'failed', error: { message: 'Synthetic failure' } }), completed);
    if (completed) await page.waitForFunction(() => window.fixturePlanReady === true);
    else {
      await page.getByText('Synthetic failure', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Flush fixture activity' }).click();
    }
    await page.waitForFunction(id => window.fixtureCalls.some(call => call.name === 'recordPlayerJourney' && call.input.sessionId === id
      && call.input.events.some(event => event.kind === 'exit')), sessionId);
    const outcomes = await page.evaluate(id => window.fixtureCalls.filter(call => call.name === 'recordPlayerJourney' && call.input.sessionId === id)
      .flatMap(call => call.input.events).filter(event => event.kind === 'outcome' && event.target === 'plan_created'), sessionId);
    assert.deepEqual(outcomes.map(({ page }) => page), completed ? ['plan'] : []);
  } finally { await context.close(); }
}

try {
  for (const [label, engine, options, clientKind] of [
    ['Chromium desktop', chromium, { viewport: { width: 1280, height: 900 } }, 'desktop_web'],
    ['WebKit iPhone', webkit, devices['iPhone 13'], 'mobile_web'],
  ]) {
    const browser = await engine.launch();
    try {
      await checkFocusBoundary(browser, options);
      await checkPlayerSignup(browser, options, 'results');
      await checkPlayerSignup(browser, options, 'fallback');
      await checkPlayerSignup(browser, options, false);
      const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
      await install(context);
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${origin}/player-signin.html`);
      await page.locator('#loginForm').getByLabel('Email', { exact: true }).fill('journey@example.test');
      await page.locator('#loginForm').getByLabel('Password', { exact: true }).fill('SyntheticFixturePassword');
      await page.locator('#loginForm button[type=submit]').click();
      await page.waitForURL(/\/athlete\?/);
      await page.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
      await page.waitForFunction(() => window.fixtureCalls?.some(call => call.name === 'recordPlayerJourney'));
      const first = await page.evaluate(() => window.fixtureCalls.find(call => call.name === 'recordPlayerJourney').input);
      assert.equal(first.entry, 'sign_in');
      assert.equal(first.clientKind, clientKind);
      assert.equal(first.playerId, playerId);
      assert.equal(first.sequence, 0);
      assert.deepEqual(first.events.map(event => [event.kind, event.page]), [['page_view', 'stats']]);
      const work = page.getByRole('navigation', { name: 'Player tabs' }).getByRole('link', { name: 'Workouts' });
      if (options.hasTouch) await work.tap();
      else { await work.focus(); await page.keyboard.press('Enter'); }
      await page.getByRole('heading', { name: 'Workouts', exact: true }).waitFor();
      const trainingLink = page.getByRole('link', { name: /Start Training/ });
      assert.equal(await trainingLink.innerText(), 'Start Training');
      assert.equal(await trainingLink.getAttribute('href'), 'https://apps.apple.com/app/id6744976472');
      await page.waitForFunction(() => window.fixtureCalls.filter(call => call.name === 'recordPlayerJourney').flatMap(call => call.input.events)
        .some(event => event.kind === 'page_view' && event.page === 'workouts'), undefined, { timeout: 25000 }).catch(async error => {
        const evidence = await page.evaluate(() => ({ calls: window.fixtureCalls, focused: document.hasFocus(), visibility: document.visibilityState }));
        throw new Error(`${label} did not record the Workouts transition: ${JSON.stringify({ evidence, errors })}`, { cause: error });
      });
      const events = await page.evaluate(() => window.fixtureCalls.filter(call => call.name === 'recordPlayerJourney').flatMap(call => call.input.events));
      assert.equal(events.filter(event => event.kind === 'click' && event.page === 'stats' && event.target === 'workouts').length, 1);
      assert.equal(events.filter(event => event.kind === 'page_view' && event.page === 'stats').length, 1);
      await page.goBack();
      await page.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
      await page.waitForFunction(() => window.fixtureCalls.some(call => call.name === 'recordInsightUsage'), undefined, { timeout: 35000 });
      const usage = await page.evaluate(() => window.fixtureCalls.find(call => call.name === 'recordInsightUsage').input);
      assert.equal(usage.schemaVersion, 2);
      assert.equal(usage.platform, 'web');
      assert.equal(usage.clientKind, clientKind);
      const wire = JSON.stringify({ first, usage, events });
      for (const privateValue of [ownerUid, 'journey@example.test', 'SyntheticFixturePassword', 'userAgent', '/athlete?', 'reportPlayer']) {
        assert.equal(wire.includes(privateValue), false, `${privateValue} must stay out of the wire payload`);
      }

      await page.evaluate(() => {
        window.fixtureJourneyOutage = true;
        window.fixtureOutageStartsAt = window.fixtureCalls.length;
      });
      await page.getByText('More on the web', { exact: true }).click();
      await page.getByRole('button', { name: /Ask the AI Coach/ }).click();
      await page.getByRole('heading', { name: 'Coach', exact: true }).first().waitFor();
      await page.waitForFunction(() => window.fixtureCalls.slice(window.fixtureOutageStartsAt)
        .some(call => call.name === 'recordPlayerJourney'), undefined, { timeout: 25000 });
      assert.equal(new URL(page.url()).searchParams.get('view'), 'coach');

      // The iPhone's full-results link carries no player ID or session token.
      await page.goto(`${origin}/athlete?userType=player&view=stats&screen=report`);
      await page.getByRole('heading', { name: 'Drill report', exact: true }).waitFor();
      await page.getByRole('button', { name: /Sprint.*2\.07/ }).waitFor();
      await page.goto(`${origin}/athlete?userType=player&view=stats`);
      await page.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
      await page.getByRole('region', { name: 'Athletic Performance' })
        .getByRole('button', { name: /Sprint.*2\.07/ }).waitFor();
      await page.locator('.stats-name').filter({ hasText: 'Synthetic Athlete' }).waitFor();
      assert.equal(await trainingLink.getAttribute('href'), 'https://apps.apple.com/app/id6744976472');
      assert.equal(await trainingLink.getAttribute('rel'), 'noopener noreferrer');
      assert.equal(await trainingLink.innerText(), 'Start Training');
      await checkTechniqueRecordings(page, options.hasTouch);

      const preview = await context.newPage();
      await preview.goto(`${origin}/athlete?preview=1&view=stats`);
      await preview.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
      assert.equal(await preview.evaluate(() => window.fixtureCalls.some(call => call.name === 'recordPlayerJourney')), false);
      await preview.close();
      assert.deepEqual(errors, []);
      await context.close();
      // Drive the real ProgramIntake and waitForJob listener through both Firestore job results.
      await checkPlanOutcome(browser, options, false);
      await checkPlanOutcome(browser, options, true);
      console.log(`${label} player journey passed`);
    } finally { await browser.close(); }
  }
} finally { await vite.close(); }
