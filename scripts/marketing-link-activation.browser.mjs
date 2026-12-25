// Exercise the visible text itself: clicking an anchor's empty padding misses
// WebKit's lost-click regression when a decorative label replaces its text node.
// Compiled local pages only; external traffic and all writes are blocked.
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from '../app/node_modules/playwright/index.mjs';
import { createHomepagePreviewServer } from './serve-homepage-preview.mjs';

let server, origin;
const browsers = new Map();
before(async () => {
  const output = process.env.MARKETING_OUTPUT ? resolve(process.env.MARKETING_OUTPUT) : fileURLToPath(new URL('../app/astro-dist/', import.meta.url));
  server = createHomepagePreviewServer({ marketingRoot: output, referenceRoot: output });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  for (const browser of browsers.values()) await browser.close();
  if (server) await new Promise(done => server.close(done));
});

async function pageFor(t, engine, route = '/', touch = false, reducedMotion = 'no-preference') {
  if (!browsers.has(engine)) browsers.set(engine, await ({ chromium, webkit })[engine].launch());
  const context = await browsers.get(engine).newContext({
    viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: touch, hasTouch: touch, reducedMotion, serviceWorkers: 'block',
  });
  await context.route('**/*', route => {
    const request = route.request();
    if (!['GET', 'HEAD'].includes(request.method())) return route.abort('blockedbyclient');
    if (new URL(request.url()).origin === origin) return route.continue();
    if (request.resourceType() === 'stylesheet') return route.fulfill({ contentType: 'text/css', body: '' });
    return route.abort('blockedbyclient');
  });
  await context.routeWebSocket(/.*/, socket => socket.close());
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
  // This is the actual enhancement which used to replace the hit text node
  // during pointerdown; an unhydrated static link cannot exercise that defect.
  await page.locator('[data-marketing-header][data-polished="true"]').waitFor();
  return page;
}

async function activateText(page, selector, touch = false, labelSelector = '.interaction-text-visual') {
  const link = page.locator(selector);
  const destination = new URL(await link.getAttribute('href'), page.url()).href;
  const label = link.locator(labelSelector);
  assert.equal(await label.count(), 1, `${selector} must expose one decorative label`);
  await label.scrollIntoViewIfNeeded();
  const box = await label.boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, 'visible text has a hit region');
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  // Exactly one physical activation, without locator retry/stability behavior
  // or script-generated click(). The normal browser anchor action must survive.
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y, { delay: 70 });
  await page.waitForURL(destination, { waitUntil: 'domcontentloaded', timeout: 4_000 });
  assert.equal(page.url(), destination);
}

for (const engine of ['chromium', 'webkit']) {
  for (const [name, route] of [['Players', '/index.html'], ['Coaches', '/coaches']]) {
    test(`${engine} desktop ${name} header Sign in follows one text click`, { timeout: 20_000 }, async t => {
      const page = await pageFor(t, engine, route);
      await activateText(page, '.pt-marketing-signin');
    });
  }
  test(`${engine} desktop Coaches/Clubs opens the Coaches page`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine);
    await activateText(page, '.pt-marketing-links a[href="/coaches"]');
  });
  test(`${engine} desktop Performance Tests opens the tests chapter`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine);
    await activateText(page, '.pt-marketing-links a[href="#tests"]');
    await page.locator('[data-showcase-enhanced]').waitFor();
    await page.locator('.pt-marketing-links a[href="#tests"][aria-current="location"]').waitFor();
    const tests = page.locator('#tests');
    assert.deepEqual(await tests.locator('button[data-test-replay]').evaluateAll(rows => rows.map(row => row.dataset.testReplay)),
      ['sprint', 'jump', 'broadJump', 'dribbling', 'changeOfDirection', 'shooting']);
    await tests.locator('a[href="/bookPerformanceTest.html"]').waitFor();
    await tests.locator('a[href^="mailto:dylank@posetek.net"]').waitFor();
  });
  test(`${engine} phone Performance Tests from Coaches opens the selected recording and returns focus`, { timeout: 30_000 }, async t => {
    const page = await pageFor(t, engine, '/coaches', true);
    await activateText(page, '.pt-marketing-links a[href="/#tests"]', true);
    const shooting = page.locator('#tests button[data-test-replay="shooting"]');
    assert.match(await shooting.innerText(), /50\.6\s*mph/i);
    await shooting.tap();
    const panel = page.locator('[data-showcase-panel="tests"]');
    await panel.locator('#poseDrillTitle').filter({ hasText: 'Shooting' }).waitFor();
    await panel.locator('#poseMetricGrid').getByText('50.6 mph', { exact: true }).waitFor();
    await panel.getByRole('button', { name: 'Close demo', exact: true }).tap();
    await panel.waitFor({ state: 'hidden' });
    assert.ok(await shooting.evaluate(button => button === document.activeElement), 'Focus returns to the shooting row');
  });
  test(`${engine} desktop menu Sign in / Sign up follows one text click`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine);
    await page.locator('summary.pt-marketing-menu-button').click();
    await activateText(page, '.pt-menu-account a[href="/signin"]');
  });
  test(`${engine} phone menu Performance Tests follows one text tap and closes`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/', true);
    await page.locator('summary.pt-marketing-menu-button').tap();
    await page.locator('[data-marketing-header][data-navigation="open"]').waitFor();
    await activateText(page, '.pt-menu-pages a[href="#tests"]', true, 'strong');
    await page.locator('.pt-marketing-menu').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.querySelector('#tests')?.contains(document.activeElement) && document.activeElement.matches('h2'));
  });
  test(`${engine} phone shows four tabs and opens the App chapter from Coaches`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/coaches', true);
    const tabs = page.locator('.pt-marketing-links a');
    assert.deepEqual(await tabs.locator('.interaction-text-source').allTextContents(), ['Players', 'Coaches/Clubs', 'Performance Tests', 'App']);
    const bounds = await tabs.evaluateAll(links => links.map(link => {
      const box = link.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, height: box.height };
    }));
    assert.ok(bounds.every(box => box.left >= 0 && box.right <= 390 && box.top === bounds[0].top && box.height >= 44));
    await activateText(page, '.pt-marketing-links a[href="/#mobile-app"]', true);
  });
  test(`${engine} phone menu Sign in / Sign up follows one text tap`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/', true);
    await page.locator('summary.pt-marketing-menu-button').tap();
    await activateText(page, '.pt-menu-account a[href="/signin"]', true);
  });
  for (const touch of [false, true]) {
    test(`${engine} ${touch ? 'phone' : 'desktop'} Players opens on the field and app side by side`, { timeout: 20_000 }, async t => {
      const page = await pageFor(t, engine, '/', touch);
      const reel = page.locator('.players-reel');
      await page.waitForFunction(() => document.querySelectorAll('.players-split video[src]').length === 2);
      const clips = await reel.locator('video').evaluateAll(videos => videos.map(video => {
        const { left, right, top, bottom, width } = video.getBoundingClientRect();
        return { left, right, top, bottom, width, silent: video.muted && video.playsInline && !video.controls, poster: !!video.poster };
      }));
      assert.equal(clips.length, 2);
      assert.ok(clips.every(v => v.silent && v.poster && v.width > 140 && v.left >= 0 && v.top > 88));
      assert.ok(clips[1].left > clips[0].left && clips[1].right > clips[0].right);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.ok(await reel.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
      const link = page.getByRole('link', { name: 'How it works' });
      if (touch) await link.tap();
      else await link.click();
      await page.waitForURL(origin + '/#profile');
      await page.waitForFunction(() => document.getElementById('profile').getBoundingClientRect().top < innerHeight / 2);
      const film = page.locator('.players-week-film video[src]');
      await film.waitFor();
      const box = await film.boundingBox();
      assert.ok(box.width >= 300 && Math.abs(box.width / box.height - .9) < .01);
      assert.ok(await film.evaluate(v => v.muted && v.playsInline && v.loop && !v.controls && !!v.poster));
      assert.ok(await page.locator('.players-week').isHidden());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });
    test(`${engine} ${touch ? 'phone' : 'desktop'} reduced motion offers the schedule and both workout reviews`, { timeout: 20_000 }, async t => {
      const page = await pageFor(t, engine, '/#profile', touch, 'reduce');
      assert.ok(await page.locator('.players-week-film').isHidden());
      const week = page.locator('.players-week');
      const review = week.locator('#players-review');
      const monday = week.getByRole('button', { name: /Passing/ });
      const wednesday = week.getByRole('button', { name: /Finishing/ });
      assert.equal(await week.locator('li').count(), 7);
      assert.equal(await monday.getAttribute('aria-pressed'), 'true');
      await review.getByText('3 drills · 17 min').waitFor();
      const [calendar, preview] = await week.locator('ol, figure').evaluateAll(elements => elements.map(element => {
        const { top, bottom, left, right, width } = element.getBoundingClientRect();
        return { top, bottom, left, right, width };
      }));
      if (touch) {
        assert.ok(calendar.width > 300 && preview.width > 300 && preview.top >= calendar.bottom);
      } else {
        assert.ok(preview.left >= calendar.right && preview.top < calendar.bottom);
      }
      if (touch) await wednesday.tap();
      else await wednesday.click();
      await review.getByText('5 drills · 24 min').waitFor();
      await review.locator('video[aria-label*="finishing"][poster]:not([src])').waitFor();
      assert.equal(await wednesday.getAttribute('aria-pressed'), 'true');
      assert.equal(await review.locator('video').evaluate(video => video.loop || video.controls), false);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await monday.press('Enter');
      await review.locator('video[aria-label*="passing"][poster]:not([src])').waitFor();
      assert.equal(await monday.getAttribute('aria-pressed'), 'true');
    });
  }
  test(`${engine} testing advances through each matched attempt before repeating`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/#retest');
    await page.waitForFunction(() => document.querySelectorAll('.players-test-reel video[src]').length === 2);
    const reels = page.locator('.players-test-reel');
    const cycles = [
      [['Vertical jump', '49.7 cm'], ['Broad jump', '2.41 m'], ['Sprint', '2.63 s'], ['Change of direction', '5.34 s']],
      [['Shooting', '17.52 m/s'], ['Passing', '0.93 s'], ['Dribbling', '4.08 s']],
    ];
    for (const [index, cycle] of cycles.entries()) {
      const reel = reels.nth(index);
      const video = reel.locator('video');
      const posters = new Set();
      for (const [name, result] of cycle) {
        await reel.getByText(name, { exact: true }).waitFor();
        assert.ok(await reel.getByText(result, { exact: true }).isVisible());
        assert.equal(await video.evaluate(v => v.loop || v.controls), false);
        posters.add(await video.getAttribute('poster'));
        // Drive the same end event even on runners without H.264 decoding.
        await video.dispatchEvent('ended');
      }
      assert.equal(posters.size, cycle.length);
      await reel.getByText(cycle[0][0], { exact: true }).waitFor();
    }
  });
  test(`${engine} Players respects reduced motion and keeps posters visible`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/', true, 'reduce');
    await page.getByRole('link', { name: 'How it works' }).tap();
    await page.waitForURL(origin + '/#profile');
    assert.ok(await page.locator('.players-page video').evaluateAll(videos =>
      videos.length >= 8 && videos.every(v => v.paused && v.poster && !v.hasAttribute('src'))));
  });
  for (const touch of [false, true]) {
    test(`${engine} ${touch ? 'phone' : 'desktop'} coach focus changes the workout film`, { timeout: 20_000 }, async t => {
      const page = await pageFor(t, engine, '/coaches/', touch);
      const focus = page.getByRole('group', { name: 'Choose a coaching focus' });
      const film = page.locator('#players .players-week-film video');
      await film.scrollIntoViewIfNeeded();
      for (const [name, clip] of [['First touch', 'first-touch'], ['Finishing', 'finishing-plan']]) {
        const button = focus.getByRole('button', { name });
        if (touch) await button.tap();
        else await button.click();
        await film.scrollIntoViewIfNeeded();
        await page.locator('#players .players-week-film video[src*="' + clip + '"]').waitFor();
        assert.equal(await button.getAttribute('aria-pressed'), 'true');
        assert.ok(await page.locator('#players .players-week').isHidden());
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
    });
    test(`${engine} ${touch ? 'phone' : 'desktop'} Coaches testing, focus, follow-up and retest`, { timeout: 30_000 }, async t => {
      const page = await pageFor(t, engine, '/coaches/', touch, 'reduce');
      const press = locator => touch ? locator.tap() : locator.click();
      const reel = page.locator('.club-reel');
      const station = name => reel.getByRole('button', { name, exact: true });
      for (const [name, cycle] of [
        ['Technique Lab', ['17.52 m/s', '0.93 s', '4.08 s']],
        ['Athletic Performance', ['49.7 cm', '2.41 m', '2.63 s', '5.34 s']],
      ]) {
        await press(station(name));
        assert.equal(await reel.locator('#technique button, #athletics button').count(), 0);
        for (const result of cycle) {
          await reel.getByText(result, { exact: true }).waitFor();
          await reel.locator('video').dispatchEvent('ended');
        }
      }
      await press(station('Ball Mastery'));
      const counters = new Set();
      for (const drill of ['Toe taps', 'Inside touches', 'Sole rolls']) {
        await reel.getByText(drill, { exact: true }).waitFor();
        counters.add(await reel.locator('.players-screen video').getAttribute('poster'));
        await press(reel.getByRole('button', { name: /Next drill/ }));
      }
      assert.equal(counters.size, 3);
      assert.equal(await reel.locator('video').count(), 2);
      assert.equal(await reel.locator('[data-scene="reps"] .players-screen video').evaluate(video =>
        getComputedStyle(video).objectFit), 'contain');
      assert.ok(await reel.locator('video').evaluateAll(videos => videos.every(v => v.paused && v.poster && !v.hasAttribute('src'))));
      assert.equal(await reel.locator('a').getAttribute('href'), '/#tests');
      const film = page.locator('.club-film video');
      assert.ok(await film.isVisible());
      assert.equal(await film.getAttribute('preload'), 'none');
      assert.match(await film.getAttribute('src'), /club-platform/);
      await press(page.getByRole('button', { name: /Play the club overview/ }));
      await page.locator('.club-film video[controls]').waitFor();
      await film.evaluate(video => video.pause());
      await press(page.locator('.club-steps a[href="#players"]'));
      await press(page.getByRole('button', { name: 'Finishing', exact: true }));
      assert.match(await page.locator('.players-review').innerText(), /Wednesday/);
      await press(page.getByRole('button', { name: 'First touch', exact: true }));
      assert.match(await page.locator('.players-review').innerText(), /Monday/);
      const roster = page.locator('.club-roster');
      assert.equal(await roster.locator('video').count(), 0);
      for (const [team, player] of [['U13', 'Sam Bennett'], ['U15', 'Riley Chen'], ['U17', 'Drew Patel']]) {
        await press(roster.getByRole('button', { name: team }));
        const table = roster.getByRole('table', { name: team + ' athlete activity' });
        await table.getByText(player).waitFor();
        assert.equal(await table.locator('tbody tr').count(), 5);
        assert.match(await table.textContent(), /Workouts completed/);
        assert.match(await table.textContent(), /Workout timer/);
        assert.equal(await table.getByRole('button').count(), 0);
      }
      await press(page.locator('.club-report summary'));
      await press(page.getByRole('button', { name: /See Sam’s practice focus/ }));
      await press(page.getByRole('button', { name: /Open Sam’s workout/ }));
      await page.getByRole('table', { name: 'Workout minutes by player' }).waitFor();
      await press(page.locator('.club-report summary'));
      await press(page.locator('.club-steps a[href="#retest"]'));
      const results = page.locator('.club-results');
      assert.match(await results.innerText(), /New focus area/i);
      const stations = results.locator('.club-station');
      assert.deepEqual(await stations.locator('h3').allTextContents(), ['Ball Mastery', 'Technique Lab', 'Athletic Performance']);
      assert.deepEqual(await stations.evaluateAll(nodes => nodes.map(el => el.querySelectorAll('tbody tr').length)), [8,9,4]);
      assert.equal(await results.locator('video').count(), 3);
      const posters = new Set();
      for (const [i, tests] of [
        [['Toe taps', '101'], ['Inside touches', '52'], ['Sole rolls', '35']],
        [['Shot speed', '17.52'], ['Dribble course', '4.08'], ['Touch to pass', '0.93']],
        [['Vertical jump', '49.7'], ['Broad jump', '2.41'], ['Sprint', '2.63'], ['Change of direction', '5.34']],
      ].entries()) {
        const station = stations.nth(i);
        for (const [label, value] of tests) {
          const others = () => stations.locator('video').evaluateAll((videos, index) =>
            videos.filter((_, j) => j !== index).map(video => video.poster), i);
          const before = await others();
          await press(station.getByRole('button', { name: label, exact: true }));
          assert.equal(await station.locator('figcaption > span').first().innerText(), label);
          assert.equal(await station.locator('figcaption strong').evaluate(el => el.firstChild.textContent), value);
          assert.deepEqual(await others(), before);
          posters.add(await station.locator('video').getAttribute('poster'));
        }
      }
      assert.equal(posters.size, 10);
      assert.equal(await results.locator('tr[data-trend="declined"]').count(), 1);
      assert.equal(await results.locator('tr[data-trend="improved"]').count(), 15);
      assert.match(await results.innerText(), /0\.07 seconds longer/);
      assert.ok(await stations.evaluateAll(rows => rows.every(row => row.scrollWidth <= row.clientWidth + 1)));
      assert.ok(await page.locator('.clubs-page > section').evaluateAll(rows => rows.every(row => row.scrollWidth <= row.clientWidth + 1)));
    });
  }

  test(`${engine} coach forms require a valid email and report only confirmed submissions`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/coaches/', true);
    const forms = page.locator('.club-enquiry');
    assert.equal(await forms.count(), 2);
    assert.match(await forms.first().innerText(), /Opens your email app/);
    // Model the static host's registration. Never dispatch a real submission.
    const posts = [];
    await page.route(origin + '/coaches/', async route => {
      if (route.request().method() === 'GET') {
        const response = await route.fetch();
        const body = (await response.text()).replace(/(<form [^>]*id="club-interest"[^>]*>)/,
          '$1<input type="hidden" name="form-name" value="club-interest">');
        return route.fulfill({ response, body });
      }
      if (route.request().method() !== 'POST') return route.fallback();
      posts.push(Object.fromEntries(new URLSearchParams(route.request().postData())));
      return route.fulfill({ status: posts.length === 1 ? 503 : 200, body: '' });
    });
    await page.reload();
    await forms.first().getByText(/Opens your email app/).waitFor({ state: 'hidden' });
    await forms.first().getByRole('button').tap();
    assert.equal(posts.length, 0);
    for (const [i, form] of [forms.first(), forms.last()].entries()) {
      await form.getByRole('textbox').fill('club+example@example.invalid');
      await form.getByRole('button').tap();
      if (i === 0) {
        await form.getByText(/couldn’t confirm/).waitFor();
        await form.getByRole('button').tap();
      }
      await form.getByText(/Thanks!/).waitFor();
    }
    assert.deepEqual(posts, Array(3).fill({ 'form-name': 'club-interest', subject: 'PoseTek club enquiry', email: 'club+example@example.invalid', 'bot-field': '' }));
  });

  test(`${engine} phone closing Sign in follows one text tap`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/', true);
    await activateText(page, '.marketing-footer-secondary', true);
  });
  test(`${engine} header Sign in preserves keyboard activation`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine);
    await page.locator('.pt-marketing-signin').press('Enter');
    await page.waitForURL(origin + '/signin', { waitUntil: 'domcontentloaded' });
  });
}
