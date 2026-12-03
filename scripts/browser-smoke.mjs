// Standing guest-UI checks against this checkout's compiled application.
// This is deliberately not authenticated Firebase or production smoke coverage.
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { chromium } from '../app/node_modules/playwright/index.mjs';
import { createHomepagePreviewServer } from './serve-homepage-preview.mjs';

let server, browser, origin;
before(async () => {
  const outputUrl = new URL('../app/astro-dist/', import.meta.url);
  const output = fileURLToPath(outputUrl);
  for (const entry of ['index.html', 'coaches/index.html', 'feedback.html', 'application.html']) {
    await stat(new URL(entry, outputUrl));
  }
  server = createHomepagePreviewServer({ marketingRoot: output, referenceRoot: output });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(); // Missing browser is a failure, never a skip.
});
after(async () => {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

async function pageFor(t) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  // The current application embeds production Firebase identifiers. Containment
  // precedes navigation: no non-local HTTP request reaches a server, including analytics.
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    // Give external font stylesheets an empty local response so CSS readiness
    // does not depend on how the browser handles an aborted @import.
    if (route.request().resourceType() === 'stylesheet') return route.fulfill({ contentType: 'text/css', body: '' });
    return route.abort('blockedbyclient');
  });
  await context.routeWebSocket(/.*/, socket => socket.close());
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => { if (new URL(request.url()).origin === origin) t.diagnostic(`Local request failed: ${request.url()} ${request.failure()?.errorText}`); });
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, [], 'guest flow raised an uncaught browser error');
  });
  return page;
}

for (const [route, title] of [
  ['/', 'Soccer testing and workouts for players | PoseTek'],
  ['/coaches', 'Soccer team testing for coaches and clubs | PoseTek'],
  ['/feedback', 'Give feedback | PoseTek'],
]) {
  test(`compiled Astro ${route} serves its own public entry`, { timeout: 30_000 }, async t => {
    const page = await pageFor(t);
    const response = await page.goto(origin + route);
    assert.equal(response.status(), 200);
    assert.equal(await page.title(), title);
  });
}

test('Coaches opening rule runs once, respects reduced motion, and stays scoped to Coaches', { timeout: 30_000 }, async t => {
  const page = await pageFor(t);
  await page.addInitScript(() => {
    window.coachOpening = { starts: 0, ends: 0 };
    for (const [type, key] of [['animationstart', 'starts'], ['animationend', 'ends']]) {
      document.addEventListener(type, event => {
        if (event.animationName === 'coach-notes-opening' && event.target.matches('.coach-opening-rule')) {
          window.coachOpening[key]++;
        }
      });
    }
  });

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(origin + '/coaches/');
  await page.waitForFunction(() => window.coachOpening.ends > 0);
  await page.locator('[data-showcase-enhanced]').waitFor();
  await page.getByRole('link', { name: 'Explore the sample team report' }).click();
  await page.waitForFunction(() => document.activeElement?.id === 'demo-heading-club');
  assert.deepEqual(await page.evaluate(() => window.coachOpening), { starts: 1, ends: 1 });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  const rule = page.locator('.coach-opening-rule');
  await rule.waitFor({ state: 'visible' });
  assert.equal(await rule.evaluate(el => getComputedStyle(el).animationName), 'none');
  assert.ok(await rule.evaluate(el => Math.abs(el.getBoundingClientRect().width - el.offsetWidth) < 1),
    'The reduced-motion rule displays at its full width.');
  assert.deepEqual(await page.evaluate(() => window.coachOpening), { starts: 0, ends: 0 });
  await page.locator('.coach-opening-rule[data-settled]').waitFor();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.equal(await rule.evaluate(el => getComputedStyle(el).animationName), 'none',
    'Turning motion back on keeps the opening rule settled.');
  const loadedFonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter(face => face.status === 'loaded').map(face => face.family.replaceAll('"', ''));
  });
  for (const family of ['Montagu Slab', 'Manrope']) assert.ok(loadedFonts.includes(family), `${family} loads with external requests blocked.`);

  await page.goto(origin + '/');
  const playerTitle = page.getByRole('heading', { name: 'What do I train next?' });
  await playerTitle.waitFor();
  assert.doesNotMatch(await playerTitle.evaluate(el => getComputedStyle(el).fontFamily), /Montagu Slab/i);
  assert.equal(await page.locator('.coach-opening-rule').count(), 0);
});

for (const route of ['/signin', '/kickai.html']) {
  test(`guest sign-in ${route}: player account dialog opens and closes`, { timeout: 30_000 }, async t => {
    const page = await pageFor(t);
    await page.goto(origin + route);
    await page.locator('#loginSubmit').waitFor({ state: 'visible' });
    assert.equal(await page.title(), 'Sign In | PoseTek');
    await page.locator('#getStartedBtn').click();
    await page.getByRole('heading', { name: 'Create your player account' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Close account creation' }).click();
    await page.locator('#signupModal').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#loginSubmit').isVisible(), true);
  });
}

test('guest admin deep link offers sign-in without rendering privileged controls', { timeout: 30_000 }, async t => {
  const page = await pageFor(t);
  await page.goto(origin + '/admin');
  const link = page.getByRole('link', { name: 'Go to sign in' });
  await link.waitFor({ state: 'visible' });
  assert.equal(await link.getAttribute('href'), '/signin?returnTo=%2Fadmin');
  await link.click();
  await page.locator('#loginSubmit').waitFor({ state: 'visible' });
});

test('privacy deep link survives a full reload', { timeout: 30_000 }, async t => {
  const page = await pageFor(t);
  await page.goto(origin + '/privacy');
  await page.getByRole('heading', { name: 'PoseTek Privacy Policy', exact: true }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: 'PoseTek Privacy Policy', exact: true }).waitFor();
  assert.equal(await page.title(), 'Privacy Policy | PoseTek');
});
