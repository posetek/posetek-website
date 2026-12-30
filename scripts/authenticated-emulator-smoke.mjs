// Synthetic player signup across the local Astro app and four Firebase emulators.
// Requires cached Java 21, Firebase emulator binaries, Playwright Chromium,
// and the explicit Backend checkout pinned in backend-source.json.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, symlink, writeFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import net from 'node:net';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from '../app/node_modules/playwright/index.mjs';
import { reviewedBackendRules } from './authenticated-emulator-source.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const projectId = 'demo-posetek-website-e2e';
const offset = 100;
const ports = { auth: 19199, firestore: 18189, functions: 15101, storage: 19399, hub: 14400, logging: 14500, websocket: 14150, astro: 14321 };
const host = '127.0.0.1';
const origin = `http://${host}:${ports.astro}`;
const require = createRequire(import.meta.url);
const pin = JSON.parse(readFileSync(path.join(root, 'backend-source.json'), 'utf8'));
const backend = reviewedBackendRules(process.env.POSETEK_BACKEND_REPO, pin.commit);
execFileSync('python3', [path.join(root, 'scripts/backend.py'), 'verify'], { stdio: 'inherit' });
const admin = require(path.join(backend.repo, 'functions/node_modules/firebase-admin'));
const { initializeTestEnvironment, assertFails } = require('../app/node_modules/@firebase/rules-unit-testing');

async function assertFreePorts() {
  for (const port of Object.values(ports)) {
    const server = net.createServer();
    await new Promise((resolve, reject) => server.once('error', reject).listen(port, host, resolve));
    await new Promise(resolve => server.close(resolve));
  }
}

function safeEnvironment(extra = {}) {
  // Do not hand local cloud credentials or app secrets to Functions subprocesses.
  const allowed = ['PATH', 'TMPDIR', 'USER', 'LANG', 'LC_ALL', 'TERM', 'JAVA_HOME', 'FIREBASE_EMULATORS_PATH', 'PLAYWRIGHT_BROWSERS_PATH'];
  const env = Object.fromEntries(allowed.filter(key => process.env[key]).map(key => [key, process.env[key]]));
  return { ...env, HOME: '/private/tmp/posetek-website-e2e-home', XDG_CONFIG_HOME: '/private/tmp/posetek-website-e2e-config',
    NO_UPDATE_NOTIFIER: '1', CI: '1', GOOGLE_CLOUD_PROJECT: projectId, GCLOUD_PROJECT: projectId, ...extra };
}

async function runOuter() {
  assert.equal(process.env.JAVA_HOME?.includes('jdk-21'), true, 'local Java 21 is required');
  assert.equal(process.env.FIREBASE_EMULATORS_PATH?.startsWith('/private/tmp/'), true, 'use cached local emulator binaries');
  assert.ok(process.env.PLAYWRIGHT_BROWSERS_PATH, 'PLAYWRIGHT_BROWSERS_PATH must identify cached local Chromium');
  await assertFreePorts();
  const rules = backend;
  console.log(`Reviewed private Backend rules from ${rules.sha}`);
  await Promise.all(['/private/tmp/posetek-website-e2e-home', '/private/tmp/posetek-website-e2e-config'].map(dir => mkdir(dir, { recursive: true })));
  const tmp = await mkdtemp(path.join(root, '.firebase-e2e-'));
  try {
    // Firebase CLI proxies admin.firestore inside the Functions emulator and
    // loses static members such as FieldValue. Restore those members only in
    // this throwaway emulator entry; production Functions source is untouched.
    const fixture = path.join(tmp, 'functions');
    await mkdir(fixture);
    await symlink(path.join(backend.repo, 'functions/node_modules'), path.join(fixture, 'node_modules'));
    await writeFile(path.join(fixture, 'package.json'), JSON.stringify({ name: 'posetek-local-functions-fixture', private: true,
      main: 'index.js', engines: { node: '22' }, dependencies: { 'firebase-admin': '12.7.0', 'firebase-functions': '4.9.0' } }));
    await writeFile(path.join(fixture, 'index.js'), `const adminPath = require.resolve(${JSON.stringify(path.join(backend.repo, 'functions/node_modules/firebase-admin'))});\n` +
      `const admin = require(adminPath);\n` +
      `const firestore = require(${JSON.stringify(path.join(backend.repo, 'functions/node_modules/@google-cloud/firestore'))});\n` +
      `require.cache[adminPath].exports = new Proxy(admin, { get(target, key, receiver) {\n` +
      `  const value = Reflect.get(target, key, receiver);\n` +
      `  if (key === 'firestore') for (const name of ['FieldValue', 'Timestamp', 'FieldPath', 'Filter']) value[name] ||= firestore[name];\n` +
      `  return value;\n` +
      `} });\n` +
      `const runtime = require(${JSON.stringify(path.join(backend.repo, 'functions/index.js'))});\n` +
      // Do not register background triggers, delivery workers or live integrations.
      `for (const name of ['validatePlayerSignupInvitation', 'redeemPlayerSignupCode', 'joinOrganization', 'getClubContext', 'getOrganizationLeaderAccess', 'getAthleteEffectiveResults', 'getAthleteTestReport']) {\n` +
      `  if (runtime[name]) exports[name] = runtime[name];\n` +
      `}\n`);
    const config = {
      functions: { source: 'functions', runtime: 'nodejs22' },
      firestore: { rules: rules.firestore }, storage: { rules: rules.storage },
      emulators: { auth: { host, port: ports.auth }, firestore: { host, port: ports.firestore, websocketPort: ports.websocket },
        functions: { host, port: ports.functions }, storage: { host, port: ports.storage },
        hub: { host, port: ports.hub }, logging: { host, port: ports.logging }, ui: { enabled: false } },
    };
    const configFile = path.join(tmp, 'firebase.json');
    await writeFile(configFile, JSON.stringify(config));
    const firebaseCli = path.join(backend.repo, 'firebase/node_modules/firebase-tools/lib/bin/firebase.js');
    const cli = spawn(process.execPath, [firebaseCli, 'emulators:exec', '--only', 'auth,firestore,functions,storage', '--project', projectId,
      '--config', configFile, 'node scripts/authenticated-emulator-smoke.mjs --inside'],
    { cwd: root, env: safeEnvironment({ POSETEK_BACKEND_REPO: rules.repo, POSETEK_BACKEND_SHA: rules.sha, FIREBASE_DEBUG_PATH: tmp }),
      stdio: ['ignore', 'pipe', 'pipe'] });
    // The Auth emulator prints its generated verification links. Keep them out
    // of console output; its disposable debug log is removed with the fixture.
    for (const stream of [cli.stdout, cli.stderr]) {
      createInterface({ input: stream }).on('line', line => { if (!line.includes('oobCode=')) console.log(line); });
    }
    const code = await new Promise((resolve, reject) => { cli.once('error', reject); cli.once('exit', resolve); });
    assert.equal(code, 0, `Firebase emulator journey exited ${code}`);
  } finally { await rm(tmp, { recursive: true, force: true }); }
}

async function waitForAstro(child) {
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`Astro dev server exited ${child.exitCode}`);
    try { const response = await fetch(origin + '/signin'); if (response.ok) return; } catch {}
    await delay(500);
  }
  throw new Error('Astro dev server did not become ready');
}

async function runInside() {
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, `${host}:${ports.auth}`);
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, `${host}:${ports.firestore}`);
  assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST, `${host}:${ports.storage}`);
  const astro = spawn('npm', ['--prefix', 'app', 'run', 'dev:astro', '--', '--host', host, '--port', String(ports.astro), '--mode', 'posetek-emulator-e2e'],
    { cwd: root, env: safeEnvironment({ PUBLIC_FIREBASE_EMULATOR_PORT_OFFSET: String(offset) }), stdio: 'inherit' });
  let browser;
  try {
    await waitForAstro(astro);
    admin.initializeApp({ projectId });
    const db = admin.firestore();
    const player = db.collection('players').doc('synthetic-invited-player');
    const code = 'PLR' + randomUUID().slice(0, 8).toUpperCase();
    const email = 'synthetic-athlete@example.test';
    const password = randomUUID();
    await player.set({ firstName: 'Synthetic', lastName: 'Athlete', coachUID: 'synthetic-coach', coachDocId: 'synthetic-coach',
      registered: false, signupCode: code, signupCodeVersion: 2 });
    browser = await chromium.launch();
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const allowed = new Set([origin, ...['auth', 'firestore', 'functions', 'storage'].map(service => `http://${host}:${ports[service]}`)]);
    const blocked = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === `http://${host}:${ports.functions}`) {
        // Hosted Functions arrives through a platform proxy. The local emulator
        // has none; supply its loopback peer as the proxy address for this run.
        return route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': host } });
      }
      if (allowed.has(url.origin)) return route.continue();
      blocked.push(url.origin);
      if (route.request().resourceType() === 'stylesheet') return route.fulfill({ contentType: 'text/css', body: '' });
      return route.abort('blockedbyclient');
    });
    await context.routeWebSocket(/.*/, socket => {
      if ([ports.astro, ports.firestore, ports.websocket].some(port => new URL(socket.url()).origin === `ws://${host}:${port}`)) return socket.connectToServer();
      blocked.push(socket.url()); socket.close();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const athletePath = view => `/athlete?player=${player.id}&userType=player&view=${view}`;
    const expectTab = async (tab, destination, name = 'Synthetic Athlete') => {
      await page.waitForFunction(expected => document.title === expected + ' | PoseTek', name);
      const tabs = page.getByRole('navigation', { name: 'Player tabs' });
      const selected = tabs.locator('[aria-current="page"]');
      await tabs.getByRole('link', { name: tab, exact: true }).and(selected).waitFor({ state: 'visible' });
      assert.equal(await selected.count(), 1);
      const { pathname, search } = new URL(page.url());
      assert.equal(pathname + search, destination);
      if (tab === 'Stats') await page.getByRole('main').getByText(name, { exact: true }).waitFor({ state: 'visible' });
    };
    const openSignIn = async (suffix = '') => {
      const response = await page.goto(origin + '/signin' + suffix);
      assert.ok((await response.text()).includes('<!-- posetek-player-signin-entry -->'), 'serve the isolated /signin document');
    };
    const signIn = async (address = email, secret = password) => {
      await page.locator('#email').fill(address);
      await page.locator('#password').fill(secret);
      await page.locator('#loginSubmit').click();
    };
    // A cold Astro dev optimizer can reload after the first browser imports.
    // Warm up on ordinary sign-in before opening a fragment that must be scrubbed.
    const warmup = await context.newPage();
    await warmup.goto(origin + '/signin');
    await warmup.locator('#loginForm').waitFor();
    await warmup.close();
    await openSignIn('#playerCode=' + code);
    await page.locator('#playerCodeSubmit').waitFor({ state: 'visible' });
    assert.ok(await page.locator('#playerCode').inputValue() === code, 'prefill the invitation field');
    assert.equal(new URL(page.url()).hash, '', 'strip the invitation fragment');
    await page.locator('#playerEmail').fill(email);
    await page.locator('#playerPassword').fill(password);
    await page.locator('#playerConfirmPassword').fill(password);
    await page.locator('#playerCodeSubmit').click();
    const continueFromAppPrompt = async created => {
      const prompt = page.getByRole('region', { name: 'Get the PoseTek app' });
      await prompt.getByText(created ? 'Account created' : 'Signed in', { exact: true }).waitFor();
      assert.equal(await prompt.getByText(/verification email/).count(), created ? 1 : 0);
      const link = prompt.getByRole('link', { name: 'Download on the App Store' });
      assert.equal(await link.getAttribute('href'), 'https://apps.apple.com/app/id6744976472');
      assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
      assert.equal(await page.locator('#playerCodeForm').count(), 0);
      assert.equal(new URL(page.url()).hash, '');
      await prompt.getByRole('button', { name: 'Continue on the web' }).click();
    };
    await continueFromAppPrompt(true);
    await expectTab('Stats', athletePath('stats'));

    const claimed = (await player.get()).data();
    assert.equal(claimed.registered, true);
    assert.equal(claimed.signupCode, undefined);
    assert.equal(claimed.authenticationUID, claimed.userUID);
    assert.ok(claimed.authenticationUID);
    assert.equal((await admin.auth().getUserByEmail(email)).uid, claimed.userUID);
    const verification = await fetch(`http://${host}:${ports.auth}/emulator/v1/projects/${projectId}/oobCodes`);
    assert.equal(verification.status, 200);
    assert.ok((await verification.json()).oobCodes.some(entry => entry.email === email && entry.requestType === 'VERIFY_EMAIL'),
      'request verification through the Auth emulator');

    await page.reload();
    await expectTab('Stats', athletePath('stats'));
    await openSignIn();
    await page.getByRole('button', { name: 'Use a different account' }).click();
    // The player fallback can still succeed if the leader lookup is missing.
    // Exercise the real account check before accepting a restored player session.
    const [leaderAccess] = await Promise.all([
      page.waitForResponse(response => response.request().method() === 'POST'
        && response.url() === `http://${host}:${ports.functions}/${projectId}/us-central1/getOrganizationLeaderAccess`),
      signIn(),
    ]);
    assert.equal(leaderAccess.status(), 200);
    assert.equal((await leaderAccess.json()).result.role, 'none');
    await expectTab('Stats', athletePath('stats'));

    // An existing login from the original invitation still requires a matching
    // player. Returning to the web must preserve the report's Workouts route.
    await openSignIn();
    await page.getByRole('button', { name: 'Use a different account' }).click();
    await page.locator('#loginForm').waitFor();
    await openSignIn('?reportPlayer=' + encodeURIComponent(player.id) + '#playerCode=' + code);
    await page.locator('#loginSuccess').filter({ hasText: /invalid or has already been used/ }).waitFor();
    await signIn();
    await continueFromAppPrompt(false);
    await expectTab('Workouts', athletePath('training'));

    await openSignIn('?returnTo=' + encodeURIComponent(athletePath('training')));
    await page.getByRole('button', { name: 'Use a different account' }).click();
    await signIn();
    await expectTab('Workouts', athletePath('training'));

    await openSignIn('?reportPlayer=' + encodeURIComponent(player.id));
    await expectTab('Workouts', athletePath('training'));

    const statsLink = `?reportPlayer=${encodeURIComponent(player.id)}&reportView=stats&returnTo=%2Fadmin`;
    await openSignIn(statsLink);
    await expectTab('Stats', athletePath('stats'));

    await openSignIn(statsLink + '&reportView=stats');
    await page.getByRole('alert').filter({ hasText: 'Reopen the original report link to continue.' }).waitFor();
    assert.equal(await page.locator('#loginForm').count(), 0);
    assert.equal(await page.locator('#signupModal, .signup-prompt').count(), 0);

    await openSignIn();
    await page.getByRole('button', { name: 'Use a different account' }).click();
    await page.locator('#loginForm').waitFor();
    await openSignIn(statsLink + '#playerCode=' + code);
    await page.getByRole('heading', { name: 'Sign in to open Stats' }).waitFor();
    await page.getByText("Sign in with this player's existing login to open their Stats.", { exact: true }).waitFor();
    await page.locator('#loginForm').waitFor();
    assert.equal(await page.locator('#signupModal, .signup-prompt').count(), 0);
    assert.equal(new URL(page.url()).hash, '');
    await signIn();
    await expectTab('Stats', athletePath('stats'));

    const orgCode = 'ORG' + randomUUID().slice(0, 8).toUpperCase();
    const organization = db.collection('organizations').doc('synthetic-organization');
    await organization.set({ name: 'Synthetic Organization', code: orgCode, codeVersion: 2, players: [] });
    const newEmail = 'synthetic-new-player@example.test';
    const newPassword = randomUUID();
    await openSignIn();
    await page.getByRole('button', { name: 'Use a different account' }).click();
    await page.getByText('Independent coach or organization code', { exact: true }).click();
    await page.getByRole('button', { name: 'Organization-code signup' }).click();
    await page.locator('#firstName').fill('Synthetic');
    await page.locator('#lastName').fill('New Player');
    await page.locator('#signupEmail').fill(newEmail);
    await page.locator('#signupPassword').fill(newPassword);
    await page.locator('#confirmPassword').fill(newPassword);
    await page.locator('#userType').selectOption('player');
    await page.locator('#orgCode').fill(orgCode);
    await page.locator('#orgSignupSubmit').click();
    await expectTab('Stats', '/athlete?userType=player&view=stats', 'Synthetic New Player');
    const newUser = await admin.auth().getUserByEmail(newEmail);
    const created = (await db.collection('players').where('userUID', '==', newUser.uid).get()).docs;
    assert.equal(created.length, 1);
    assert.equal(created[0].data().organization.path, organization.path);

    const expectAccountMismatch = async () => {
      const error = page.locator('#loginError');
      await error.filter({ hasText: "Use this player's login to open Stats." }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/signin');
      assert.equal(await page.getByRole('navigation', { name: 'Player tabs' }).count(), 0);
    };
    await openSignIn(statsLink);
    await expectAccountMismatch();
    await page.getByRole('button', { name: 'Continue with signed-in account' }).click();
    await expectAccountMismatch();
    await page.getByRole('button', { name: 'Use a different account' }).click();
    await signIn(newEmail, newPassword);
    await expectAccountMismatch();
    await page.getByRole('button', { name: 'Use a different account' }).click();
    await signIn();
    await expectTab('Stats', athletePath('stats'));

    const second = await fetch(`http://${host}:${ports.auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'synthetic-stranger@example.test', password: randomUUID(), returnSecureToken: true }),
    });
    assert.equal(second.status, 200, 'second synthetic account must be created locally');
    const { idToken, localId } = await second.json();
    const retry = await fetch(`http://${host}:${ports.functions}/${projectId}/us-central1/redeemPlayerSignupCode`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}`, 'x-forwarded-for': host },
      body: JSON.stringify({ data: { code } }),
    });
    assert.equal(retry.status, 404, `used invitation retry returned ${retry.status}: ${await retry.text()}`);
    const rules = await initializeTestEnvironment({ projectId, firestore: { host, port: ports.firestore } });
    try {
      await assertFails(rules.authenticatedContext(localId).firestore().doc(player.path).get());
    } finally { await rules.cleanup(); }
    assert.equal(errors.length, 0, `browser errors: ${errors.join('; ')}`);
    assert.deepEqual([...new Set(blocked)].filter(value => !['https://fonts.googleapis.com', 'https://images.unsplash.com'].includes(value)), []);
    await context.close();
    console.log('Authenticated emulator journey passed: prefilled signup, verification, Stats report sign-in and account switching, malformed report rejection, legacy Training, organization signup, one-time claim and stranger denial');
  } finally {
    await browser?.close();
    astro.kill('SIGTERM');
    await new Promise(resolve => { if (astro.exitCode !== null) resolve(); else astro.once('exit', resolve); });
    await Promise.all(admin.apps.map(app => app.delete()));
  }
}

if (process.argv.includes('--inside')) await runInside(); else await runOuter();
