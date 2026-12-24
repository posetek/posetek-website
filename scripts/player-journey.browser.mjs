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
const playerId = ${JSON.stringify(playerId)}, uid = ${JSON.stringify(ownerUid)};
const player = {firstName:'Synthetic', lastName:'Athlete', authenticationUID:uid, userUID:uid, organizationId:'test-club', teamId:'test-team'};
const user = {uid,email:'journey@example.test',reload:async()=>{},getIdTokenResult:async()=>({claims:{email:'journey@example.test'}})};
const listeners = new Set();
export const auth = {
  currentUser: sessionStorage.getItem('fixture-auth') ? user : null,
  onAuthStateChanged(fn) { listeners.add(fn); queueMicrotask(()=>{ if(listeners.has(fn)) fn(auth.currentUser); }); return ()=>listeners.delete(fn); },
  async signInWithEmailAndPassword() { sessionStorage.setItem('fixture-auth','1'); auth.currentUser=user; listeners.forEach(fn=>fn(user)); return {user}; },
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
      return {id,get:async()=>snapshot,update:async()=>{},collection:name=>collection(path+'/'+id+'/'+name),onSnapshot(listener){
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
  if(name==='getClubContext') return {data:{role:'player',organization:{id:'test-club',name:'Synthetic Club',schemaVersion:2},organizations:[],teams:[],players:[{id:playerId}]}};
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

// Only the middle pass in the latest session has video and a 3D replay.
const stations = `
window.fixtureClips = [];
export const stationSource = player => ({
  watchResults(show) {
    const attempt = (drill, number, scores) => ({
      player, drill, number, id: drill + number, event: 'synthetic', recordedAt: 1793472000000 + number,
      video: { generation: '1', mime: 'video/mp4' }, replay: null, hit: null, ...scores,
    });
    show([
      attempt('passing', 3, { accuracy: 80, video: null }),
      attempt('passing', 2, { accuracy: 90, interval: .86, speed: 12.1, replay: { generation: '1' } }),
      attempt('passing', 1, { accuracy: 70, video: null }),
      attempt('dribbling', 1, { courseTime: 6.1, dribbleStart: 'fed' }),
      attempt('shooting', 1, { speed: 19.5, isGoal: true }),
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
export async function loadAttempt() {
  const pose = [0, .05].map(t => ({ t, segment: 0, joints: Array(17).fill([0, 0, 1]) }));
  const track = { times: [0, .05], audit: 0, pose, ball: [] };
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
    if (url.pathname === '/player-signin.html') return route.fulfill({ contentType: 'text/html', body: signIn });
    if (url.pathname === '/__focus-boundary.html') return route.fulfill({ contentType: 'text/html', body: focusBoundary });
    if (url.pathname === '/__plan-outcome.html') return route.fulfill({ contentType: 'text/html', body: planOutcome });
    return route.continue();
  });
}

async function checkTechniqueRecordings(page, touch) {
  const lab = page.getByRole('region', { name: 'Technique Lab' });
  const tabs = page.getByRole('group', { name: 'Results', exact: true });
  const press = button => touch ? button.tap() : button.click();
  const h264 = await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.64001e"'));
  const requests = [];
  await lab.waitFor();
  assert.deepEqual(await tabs.getByRole('button').allTextContents(), ['Overview', 'Technique Lab', 'Ball Mastery', 'Athletic']);
  await press(tabs.getByRole('button', { name: 'Ball Mastery' }));
  await page.getByRole('heading', { name: 'Toe Taps' }).waitFor();
  await press(tabs.getByRole('button', { name: 'Overview' }));
  for (const [drill, label, id] of [
    ['Passing', 'Pass', 'passing2'], ['Dribbling', 'Run', 'dribbling1'], ['Shooting', 'Shot', 'shooting1'],
  ]) {
    await tabs.getByRole('button', { name: 'Overview', pressed: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.fixtureClips), requests, 'Overview must not fetch recordings');
    await press(lab.getByRole('button', { name: new RegExp(drill) }));
    await tabs.getByRole('button', { name: 'Technique Lab', pressed: true }).waitFor();
    if (drill === 'Dribbling') {
      await press(page.getByRole('button', { name: /retry|try again/i }));
      requests.push(id);
    }
    const video = page.locator(`video[controls][playsinline][aria-label="${label} recording"][src^="blob:"]`);
    if (h264) {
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
    assert.equal(await page.getByRole('dialog').count(), 0);
    requests.push(id);
    assert.deepEqual(await page.evaluate(() => window.fixtureClips), requests);
    if (drill === 'Passing') {
      assert.equal(await page.getByLabel('Choose a pass').inputValue(), id);
      if (h264) {
        await press(page.getByRole('button', { name: 'Solo replay' }));
        const dialog = page.getByRole('dialog');
        await press(dialog.getByRole('button', { name: 'Camera' }));
        await dialog.getByRole('button', { name: '3D replay' }).waitFor();
        await press(dialog.getByRole('button', { name: 'Done' }));
      }
      await page.getByLabel('Choose a pass').selectOption('passing1');
      await video.waitFor({ state: 'detached' });
      await page.getByText(/No recording available/).waitFor();
    }
    await press(page.getByRole('button', { name: 'Overview', exact: true }));
    await lab.waitFor();
    assert.equal(await video.count(), 0);
  }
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
      const trainingLink = page.getByRole('link', { name: /Get the app to train/ });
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
      await page.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
      await page.getByRole('region', { name: 'Athletic Performance' })
        .getByRole('button', { name: /Sprint.*2\.07/ }).waitFor();
      await page.locator('.stats-name').filter({ hasText: 'Synthetic Athlete' }).waitFor();
      assert.equal(await trainingLink.getAttribute('href'), 'https://apps.apple.com/app/id6744976472');
      assert.equal(await trainingLink.getAttribute('rel'), 'noopener noreferrer');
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
