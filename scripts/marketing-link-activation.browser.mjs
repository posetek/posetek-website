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

async function scrollToStation(page, id) {
  await page.locator('#' + id).evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
}

async function pageFor(t, engine, route = '/', touch = false, reducedMotion = 'no-preference', javaScriptEnabled = true) {
  if (!browsers.has(engine)) browsers.set(engine, await ({ chromium, webkit })[engine].launch());
  const context = await browsers.get(engine).newContext({
    viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: touch, hasTouch: touch, reducedMotion, javaScriptEnabled, serviceWorkers: 'block',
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
  if (javaScriptEnabled) await page.locator('[data-marketing-header][data-polished="true"]').waitFor();
  // The header and the page island initialize separately. The station buttons
  // exist in the static markup before React has attached their handlers.
  if (javaScriptEnabled && route.startsWith('/coaches')) {
    await page.locator('astro-island:not([ssr]) main.clubs-page').waitFor();
  }
  return page;
}

// Shipping Safari (18.6) gives position: relative on a table row no effect, so a
// layer positioned against a row is placed against the page and can cover it.
// Chromium and Playwright's WebKit honor the row. Apply Safari's rule before
// asking what takes a click, or these checks cannot fail where Safari does.
const SAFARI_TABLE_ROWS = 'tr, thead, tbody, tfoot { position: static !important; }';

// Rows and row groups that still lay out as table parts but ask to be positioned.
function positionedTableRows(page) {
  return page.evaluate(() => [...document.querySelectorAll('tr, thead, tbody, tfoot, col, colgroup')].filter(el => {
    const style = getComputedStyle(el);
    return style.display.startsWith('table-') && style.position !== 'static';
  }).map(el => el.outerHTML.slice(0, 90)));
}

// Sample every screen of the page. A control that takes a point more than a few
// pixels outside its own box is drawing an invisible layer over something else.
function strayControls(page) {
  return page.evaluate(async () => {
    const controls = 'a, button, input, select, textarea, summary, label, [role=button], [tabindex]';
    const outside = (el, x, y) => Math.min(...[...el.getClientRects()].map(r =>
      Math.max(r.left - x, x - r.right, r.top - y, y - r.bottom, 0)));
    const strays = new Map();
    const height = document.documentElement.scrollHeight;
    for (let top = 0; top < height; top += innerHeight) {
      scrollTo(0, top);
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) {
        const x = (i + .5) * innerWidth / 24, y = (j + .5) * innerHeight / 24;
        const control = document.elementFromPoint(x, y)?.closest(controls);
        if (!control?.getClientRects().length) continue;
        const distance = Math.round(outside(control, x, y));
        if (distance <= 4) continue;
        const label = control.tagName.toLowerCase() + ' "' + (control.getAttribute('aria-label') || control.textContent || '').trim().slice(0, 32) + '"';
        const entry = strays.get(control) ?? { control: label, points: 0, farthest: 0 };
        entry.points++;
        entry.farthest = Math.max(entry.farthest, distance);
        strays.set(control, entry);
      }
    }
    scrollTo(0, 0);
    return [...strays.values()];
  });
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
  test(`${engine} Performance Tests has its own page with six athletic replays`, { timeout: 25_000 }, async t => {
    const page = await pageFor(t, engine);
    await page.setViewportSize({ width: 651, height: 708 });
    await activateText(page, '.pt-marketing-links a[href="/performance-tests/"]');
    const current = page.locator('.pt-marketing-links a[aria-current="page"]');
    assert.equal(await current.getAttribute('href'), '/performance-tests/');
    const panel = page.locator('#tests');
    await page.locator('#technique .pass-replay canvas').waitFor();
    assert.equal(await page.locator('.players-intro, .players-tests, .station-index').count(), 0);
    assert.equal(await panel.getByRole('group', { name: 'Choose a performance test' }).getByRole('button').count(), 6);
    const ids = ['technique', 'tests', 'ball-mastery', 'how-it-works'];
    assert.deepEqual(await page.locator('.test-station').evaluateAll(sections => sections.map(el => el.id)), ids);
    for (const [width, height] of [[320,568], [390,844], [651,708], [844,390], [1440,900]]) {
      await page.setViewportSize({ width, height });
      for (const id of ids) {
        await scrollToStation(page, id);
        const size = await page.locator('#' + id).evaluate(el => {
          const top = document.querySelector('.pt-marketing-bar').getBoundingClientRect().bottom;
          const box = el.getBoundingClientRect();
          return { belowHeader: box.top - top, overflow: box.bottom - innerHeight, extraWidth: document.documentElement.scrollWidth - innerWidth };
        });
        assert.ok(Math.abs(size.belowHeader) <= 1 && size.overflow <= 1 && size.extraWidth <= 0,
          id + ' must fit below the site header at ' + width + ' × ' + height + ' ' + JSON.stringify(size));
      }
    }
    await scrollToStation(page, 'tests');
    await panel.locator('#landingPoseCanvas').waitFor();
    for (const [key,value] of Object.entries({jump:'21.8 in',broadJump:'6.22 ft',dribbling:'7.48 s',changeOfDirection:'4.68 s',shooting:'50.6 mph',sprint:'12.5 mph'})) {
      const choice = panel.locator('[data-test-replay="' + key + '"]');
      await choice.press('Enter');
      assert.equal(await choice.getAttribute('aria-pressed'), 'true');
      await panel.locator('dd').filter({hasText:value}).waitFor();
    }
    await page.reload();
    await page.locator('#technique .pass-replay canvas').waitFor();
    assert.equal(await page.locator('.test-station').first().getAttribute('id'), 'technique');
  });
  test(`${engine} legacy Performance Tests URLs resolve on the new page`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/?utm_source=coach#tests');
    await page.waitForURL(origin + '/performance-tests/?utm_source=coach');
    await page.locator('#technique .pass-replay canvas').waitFor();
    await page.goto(origin + '/#technique');
    await page.waitForURL(origin + '/performance-tests/#technique');
    await page.locator('#technique canvas[aria-label^="3D shooting"]').waitFor();
  });
  test(`${engine} phone switches paired clips, rotates each 3D test and pauses the team circuit`, { timeout: 35_000 }, async t => {
    const page = await pageFor(t, engine, '/coaches', true);
    await activateText(page, '.pt-marketing-links a[href="/performance-tests/"]', true);
    await page.locator('#technique .pass-replay canvas').waitFor();
    await scrollToStation(page, 'ball-mastery');
    const mastery = page.locator('#ball-mastery');
    for (const [name, value] of [['Toe taps', '101 touches'], ['Inside touches', '52 reps'], ['Sole rolls', '35 rolls']]) {
      await mastery.getByRole('button', {name: new RegExp(name)}).tap();
      await mastery.locator('dd').filter({hasText:value}).waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll('#ball-mastery video')].every(v => v.hasAttribute('src')));
      assert.equal(await mastery.locator('video').count(), 2);
    }
    await scrollToStation(page, 'technique');
    const lab = page.locator('#technique');
    for (const [name, value] of [['Shooting','17.52 m/s'],['Passing','17.25 m/s'],['Dribbling','4.08 s']]) {
      await lab.getByRole('button', {name: new RegExp(name)}).tap();
      const canvas = lab.locator('canvas[aria-label^="3D ' + name.toLowerCase() + ' replay"]');
      await canvas.waitFor();
      await lab.locator('dd').filter({hasText:value}).waitFor();
      await lab.getByRole('button', {name:'Pause pose playback'}).tap();
      const slider = lab.getByRole('slider', {name:'Replay position'});
      const frame = await slider.inputValue();
      const image = await canvas.evaluate(el => el.toDataURL());
      const rect = await canvas.boundingBox();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 48, y, { steps: 5 });
      await page.mouse.up();
      const changed = previous => document.querySelector('#technique canvas').toDataURL() !== previous;
      await page.waitForFunction(changed, image);
      const rotated = await canvas.evaluate(el => el.toDataURL());
      await canvas.press('ArrowRight');
      await page.waitForFunction(changed, rotated);
      assert.equal(await slider.inputValue(), frame);
      await lab.getByRole('button', {name:'Free view'}).tap();
      await lab.getByRole('button', {name:'Follow'}).tap();
      await lab.getByRole('checkbox', {name:/Show D1 ghost/}).uncheck();
      assert.equal(await lab.getByText('Observed only').count(), 0);
      await lab.getByLabel('Playback speed').selectOption('1');
      await lab.getByRole('button', {name:'Play pose playback'}).tap();
      await page.waitForFunction(f => document.querySelector('#technique input[type=range]').value !== f, frame);
    }
    await scrollToStation(page, 'how-it-works');
    await page.getByRole('button', {name:'Pause rotation'}).tap();
    await page.getByRole('button', {name:'Play rotation'}).waitFor();
    assert.ok(await page.locator('#ball-mastery video').evaluateAll(nodes => nodes.every(v => v.paused)));
    assert.equal(await page.locator('.circuit-runner').count(), 2);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
  test(`${engine} each station advances on playback and updates its results`, { timeout: 55_000 }, async t => {
    const page = await pageFor(t, engine, '/performance-tests/', true);
    await page.locator('#technique .pass-replay canvas').waitFor();
    // Some Linux test browsers have no H.264 decoder. In that case
    // drive the native player boundary explicitly, including a phone
    // ending first. With a decoder both clips play through normally.
    const simulated = await page.locator('#ball-mastery video').evaluateAll(clips => {
      if (clips[0].canPlayType('video/mp4; codecs="avc1.42E01E"')) return false;
      for (const clip of clips) clip.play = async () => {};
      return true;
    });
    for (const [id, metric] of [['technique','17.25 m/s'], ['tests','21.8 in'], ['ball-mastery','52 reps']]) {
      await scrollToStation(page, id);
      const station = page.locator('#' + id);
      if (id === 'ball-mastery' && simulated) {
        await station.locator('video[src]').first().waitFor();
        await station.locator('video').evaluateAll(([field, phone]) => {
          for (const video of [phone, field]) {
            Object.defineProperty(video, 'ended', {value:true});
            video.dispatchEvent(new Event('ended'));
          }
        });
      }
      await station.locator('.station-choices button:nth-child(2)[aria-pressed="true"]').waitFor({timeout: 16_000});
      await station.locator('dd').filter({hasText:metric}).waitFor();
    }
    assert.equal(await page.locator('#technique .station-choices button').nth(1).getAttribute('aria-pressed'), 'true');
  });
  test(`${engine} reduced motion leaves every station idle until a user controls it`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/performance-tests/', true, 'reduce');
    await scrollToStation(page, 'tests');
    await page.locator('#landingPoseCanvas').waitFor();
    assert.equal(await page.locator('#posePlayButton').getAttribute('aria-pressed'), 'false');
    await scrollToStation(page, 'ball-mastery');
    assert.equal(await page.locator('#ball-mastery video[src]').count(), 0);
    await scrollToStation(page, 'technique');
    await page.locator('#technique').getByRole('button', {name:'Play pose playback'}).waitFor();
    await scrollToStation(page, 'how-it-works');
    await page.getByRole('button', {name:'Play rotation'}).waitFor();
    const running = await page.locator('.circuit-runner').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().x));
    assert.ok(running.every(x => x > 25) && running[0] !== running[1]);
  });

  test(`${engine} phone shows four tabs and opens the App page from Coaches`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/coaches', true);
    const tabs = page.locator('.pt-marketing-links a');
    assert.deepEqual(await tabs.locator('.interaction-text-source').allTextContents(), ['Players', 'Coaches/Clubs', 'App', 'Performance Tests']);
    const bounds = await tabs.evaluateAll(links => links.map(link => {
      const box = link.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, height: box.height };
    }));
    assert.ok(bounds.every(box => box.left >= 0 && box.right <= 390 && box.top === bounds[0].top && box.height >= 44));
    await activateText(page, '.pt-marketing-links a[href="/app"]', true);
    await page.locator('.pt-marketing-links a[href="/app"][aria-current="page"]').waitFor();
    const gallery = page.locator('.native-gallery');
    await page.locator('astro-island:not([ssr]) .native-gallery').waitFor();
    await gallery.getByRole('button', { name: 'Plan your week' }).tap();
    await gallery.getByRole('button', { name: /Enlarge Today.s session screenshot/ }).tap();
    const viewer = gallery.getByRole('dialog');
    await viewer.getByRole('button', { name: 'Next app screen' }).tap();
    const weekly = viewer.getByRole('img', { name: 'Weekly programming' });
    await weekly.evaluate(image => image.decode());
    assert.equal(await weekly.evaluate(image => image.naturalWidth), 1206);
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'hidden' });
    await gallery.getByRole('button', { name: 'Enlarge Weekly programming screenshot' }).waitFor();
    await page.locator('main + footer .marketing-footer-brand').waitFor();
    assert.equal(await page.locator('main section').count(), 1);
  });
  test(`${engine} phone auto-advances while keeping Pause in reach`, { timeout: 25_000 }, async t => {
    const page = await pageFor(t, engine, '/app', true);
    const gallery = page.locator('astro-island:not([ssr]) .native-gallery');
    await gallery.getByRole('button', { name: 'Play tour', exact: true }).tap();
    await gallery.getByRole('button', { name: 'Open all attempts' }).waitFor({ timeout: 14_000 });
    const pause = gallery.getByRole('button', { name: 'Pause tour', exact: true });
    const header = await page.locator('[data-marketing-header]').boundingBox();
    assert.ok((await pause.boundingBox()).y >= header.y + header.height);
    await pause.tap();
    await gallery.getByRole('button', { name: 'Play from here' }).waitFor();
  });
  test(`${engine} short phone landscape keeps a Pause control beside the preview`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/app', true);
    await page.setViewportSize({ width: 568, height: 320 });
    const gallery = page.locator('astro-island:not([ssr]) .native-gallery');
    await gallery.getByRole('button', { name: 'Play tour', exact: true }).tap();
    const pause = gallery.getByRole('button', { name: 'Pause walkthrough' });
    await page.waitForFunction(() => {
      const box = document.querySelector('.tour-compact').getBoundingClientRect();
      const header = document.querySelector('[data-marketing-header]').getBoundingClientRect();
      return box.top >= header.bottom && box.bottom <= innerHeight;
    });
    await pause.tap();
    await gallery.getByRole('button', { name: 'Play walkthrough' }).waitFor();
  });
  test(`${engine} App tour moves from Stats to a separate, scrubbable recorded rep`, { timeout: 25_000 }, async t => {
    const page = await pageFor(t, engine, '/app');
    const gallery = page.locator('astro-island:not([ssr]) .native-gallery');
    const click = name => gallery.getByRole('button', { name, exact: true }).click();
    await click('Play tour');
    await click('Pause tour');
    await click('Open left-course dribble');
    await click('Open all attempts');
    await click('Open Session 1');
    const rep = gallery.locator('[data-rep="dribbling"]');
    await rep.locator('canvas').waitFor();
    const slider = rep.getByRole('slider');
    await page.waitForFunction(() => document.querySelector('[data-rep="dribbling"] input')?.valueAsNumber > 0);
    await click('Pause sample replay');
    await slider.press('Home');
    await slider.press('ArrowRight');
    assert.equal(await slider.inputValue(), '1');
    await click('Enlarge sample replay');
    const viewer = gallery.getByRole('dialog');
    await viewer.getByRole('button', { name: 'Play sample replay' }).waitFor();
    await page.waitForFunction(() => document.querySelector('dialog input')?.valueAsNumber === 1);
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.querySelector('.native-device input')?.valueAsNumber === 1);
    await click('View app screen');
    await gallery.getByRole('button', { name: 'Enlarge Break down the turn screenshot' }).waitFor();
    await click('Next app screen');
    const still = gallery.getByRole('button', { name: 'Enlarge Watch the sprint screenshot' });
    await still.waitFor();
    await gallery.locator('[data-rep="sprint"] canvas').waitFor();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await still.waitFor();
    await click('Play a separate sample rep');
    await gallery.locator('[data-rep="sprint"] canvas').waitFor();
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
    test(`${engine} ${touch ? 'phone' : 'desktop'} coach focus changes the workout film`, { timeout: 30_000 }, async t => {
      const page = await pageFor(t, engine, '/coaches/', touch);
      const focus = page.getByRole('group', { name: 'Choose a coaching focus' });
      const film = page.locator('#players .players-week-film video');
      // Linux WebKit can stall input while tearing down a playing MP4.
      // Exercise autoplay denial on the first two selections there, then
      // restore native playback for the final selection. Other browsers
      // use native playback throughout. Check the MP4 bytes in both cases.
      let denied = engine === 'webkit' && process.platform === 'linux';
      const restorePlayback = denied && await page.evaluateHandle(() => {
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          if (!this.closest('#players .players-week-film')) return play.call(this);
          this.dataset.autoplayDenied = 'true';
          return Promise.reject(new DOMException('Autoplay blocked', 'NotAllowedError'));
        };
        return () => { HTMLMediaElement.prototype.play = play; };
      });
      const expectFilm = async clip => {
        await film.scrollIntoViewIfNeeded();
        await page.waitForFunction(({ clip, denied }) => {
          const video = document.querySelector('#players .players-week-film video');
          if (!video?.src.includes(clip)) return false;
          if (denied) return video.paused && video.dataset.autoplayDenied === 'true';
          return video.readyState >= 1 || !video.canPlayType('video/mp4; codecs="avc1.42E01E"');
        }, { clip, denied });
        assert.ok(await film.isVisible());
        const { src, poster } = await film.evaluate(video => ({ src: video.src, poster: video.poster }));
        assert.equal(new URL(src).origin, origin);
        assert.ok(new URL(poster).pathname.includes(clip));
        const response = await fetch(src, { headers: { Range: 'bytes=0-31' }, redirect: 'error' });
        assert.equal(response.status, 206);
        assert.equal(response.headers.get('content-type'), 'video/mp4');
        assert.equal(Buffer.from(await response.arrayBuffer()).toString('ascii', 4, 8), 'ftyp');
      };
      await expectFilm('first-touch');
      assert.equal(await focus.getByRole('button', { name: 'First touch' }).getAttribute('aria-pressed'), 'true');
      for (const [name, clip] of [['Finishing', 'finishing-plan'], ['First touch', 'first-touch']]) {
        if (restorePlayback && name === 'First touch') {
          await restorePlayback.evaluate(restore => restore());
          await restorePlayback.dispose();
          denied = false;
        }
        const button = focus.getByRole('button', { name });
        if (touch) await button.tap();
        else await button.click();
        await expectFilm(clip);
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
      assert.equal(await reel.locator('a').getAttribute('href'), '/performance-tests/');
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

  for (const touch of [false, true]) {
    const size = touch ? 'phone' : 'desktop';
    test(`${engine} ${size} Coaches email boxes take one real click and typing under Safari's table rules`, { timeout: 25_000 }, async t => {
      const page = await pageFor(t, engine, '/coaches/', touch);
      await page.addStyleTag({ content: SAFARI_TABLE_ROWS });
      const inputs = page.locator('.club-enquiry input[type=email]');
      assert.equal(await inputs.count(), 2);
      for (const [i, input] of (await inputs.all()).entries()) {
        await input.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const box = await input.boundingBox();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        // fill() and locator actions hide a covering layer. Ask the page what is
        // under the pointer, then send one physical activation and real key presses.
        const under = await page.evaluate(([x, y]) => {
          const el = document.elementFromPoint(x, y);
          return [el?.tagName, el?.getAttribute('name'), el && getComputedStyle(el).cursor !== 'pointer'];
        }, [x, y]);
        assert.deepEqual(under, ['INPUT', 'email', true], 'email box ' + (i + 1) + ' must be what the pointer reaches');
        if (touch) await page.touchscreen.tap(x, y);
        else await page.mouse.click(x, y, { delay: 70 });
        const address = 'coach' + i + '@example.invalid';
        await page.keyboard.type(address);
        assert.equal(await input.inputValue(), address);
        assert.ok(await input.evaluate(el => document.activeElement === el));
      }
    });
    test(`${engine} ${size} public pages have no control taking clicks away from its own box`, { timeout: 45_000 }, async t => {
      const page = await pageFor(t, engine, '/coaches/', touch, 'reduce');
      for (const path of ['/coaches/', '/', '/app/', '/performance-tests/']) {
        if (path !== '/coaches/') {
          await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
          await page.locator('[data-marketing-header][data-polished="true"]').waitFor();
        }
        assert.deepEqual(await positionedTableRows(page), [],
          path + ': Safari ignores position on a table row; position against the table or a cell');
        await page.addStyleTag({ content: SAFARI_TABLE_ROWS });
        assert.deepEqual(await strayControls(page), [], path + ' ' + size);
      }
    });
    test(`${engine} ${size} Coaches result rows select from any cell and keep their bars in the row`, { timeout: 25_000 }, async t => {
      const page = await pageFor(t, engine, '/coaches/', touch, 'reduce');
      await page.addStyleTag({ content: SAFARI_TABLE_ROWS });
      const athletic = page.locator('.club-station[data-station=athletic]');
      const sprint = athletic.locator('tbody tr').filter({ hasText: 'Sprint' });
      const button = sprint.getByRole('button', { name: 'Sprint', exact: true });
      const activate = async (cell, pointer) => {
        await cell.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const box = await cell.boundingBox();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        assert.equal(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor === 'pointer', [x, y]), pointer);
        if (touch) await page.touchscreen.tap(x, y);
        else await page.mouse.click(x, y, { delay: 70 });
      };
      // The number under "This time", not the label, selects and pins the row.
      await activate(sprint.locator('td').nth(1), true);
      await athletic.locator('tbody tr[data-current=true]').filter({ hasText: 'Sprint' }).waitFor();
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      assert.equal(await athletic.locator('figcaption > span').first().innerText(), 'Sprint');
      await activate(sprint.locator('td').nth(2), true);
      assert.equal(await button.getAttribute('aria-pressed'), 'false');
      await button.press('Enter');
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      // A row with no recording is not a control.
      const mastery = page.locator('.club-station[data-station=mastery]');
      const selected = await mastery.locator('tbody tr[data-current=true]').innerText();
      await activate(mastery.locator('tbody tr').filter({ hasText: 'Overall score' }).locator('td').nth(1), false);
      assert.equal(await mastery.locator('tbody tr[data-current=true]').innerText(), selected);
      // Each pair of bars starts 9px below the middle of its own row and spans the table.
      const bars = await athletic.locator('tbody tr').evaluateAll(rows => rows.map(row => {
        const r = row.getBoundingClientRect(), table = row.closest('table').getBoundingClientRect();
        return [...row.querySelectorAll('.club-distance i')].map(bar => {
          const b = bar.getBoundingClientRect();
          return { left: b.left - table.left, belowMiddle: b.top - (r.top + r.height / 2), share: b.width / table.width, height: b.height };
        });
      }));
      assert.equal(bars.length, 4);
      for (const pair of bars) {
        assert.equal(pair.length, 2);
        const [before, now] = pair;
        assert.ok(Math.abs(before.left) < 1 && Math.abs(now.left) < 1 && Math.abs(before.belowMiddle - 9) < 1 &&
          Math.abs(now.belowMiddle - 15) < 1 && before.height === 3 && now.height === 3 &&
          Math.max(before.share, now.share) > .995 && Math.max(before.share, now.share) < 1.005 &&
          Math.min(before.share, now.share) > .85, JSON.stringify(pair));
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });
  }

  for (const path of ['/coaches/', '/performance-tests/']) {
    test(`${engine} ${path} email forms take taps, validate and recover after a failed submission`, { timeout: 25_000 }, async t => {
      const page = await pageFor(t, engine, path, true);
      const forms = page.locator('.club-enquiry');
      const count = path === '/coaches/' ? 2 : 1;
      assert.equal(await forms.count(), count);
      assert.match(await forms.first().innerText(), /Opens your email app/);
      // Model the static host's registration. Never dispatch a real submission.
      const posts = [];
      await page.route(/\/(coaches|performance-tests)\/$/, async route => {
        if (route.request().method() === 'GET') {
          const response = await route.fetch();
          const body = (await response.text()).replace(/(<form [^>]*id="club-interest"[^>]*>)/,
            '$1<input type="hidden" name="form-name" value="club-interest">');
          return route.fulfill({ response, body });
        }
        if (route.request().method() !== 'POST') return route.fallback();
        assert.equal(route.request().url(), origin + '/coaches/');
        posts.push(Object.fromEntries(new URLSearchParams(route.request().postData())));
        return route.fulfill({ status: posts.length === 1 ? 503 : 200, body: '' });
      });
      await page.reload();
      await forms.first().getByText(/Opens your email app/).waitFor({ state: 'hidden' });
      await forms.first().getByRole('button').tap();
      assert.equal(posts.length, 0);
      for (const [i, form] of (await forms.all()).entries()) {
        const input = form.getByRole('textbox');
        await input.tap();
        await page.keyboard.type('club+example');
        assert.equal(await input.inputValue(), 'club+example');
        await form.getByRole('button').tap();
        assert.equal(posts.length, i ? 2 : 0);
        await input.tap();
        await page.keyboard.press('End');
        await page.keyboard.type('@example.invalid');
        assert.equal(await input.inputValue(), 'club+example@example.invalid');
        await form.getByRole('button').tap();
        if (i === 0) {
          await form.getByText(/couldn’t confirm/).waitFor();
          await form.getByRole('button').tap();
        }
        await form.getByText(/Thanks!/).waitFor();
      }
      assert.deepEqual(posts, Array(count + 1).fill({ 'form-name': 'club-interest', subject: 'PoseTek club enquiry', email: 'club+example@example.invalid', 'bot-field': '' }));
    });
  }

  test(`${engine} phone header Sign in follows one text tap`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine, '/', true);
    await activateText(page, '.pt-marketing-signin', true);
  });
  test('Public navigation and footer work with scripts disabled in ' + engine, { timeout: 30_000 }, async t => {
    const page = await pageFor(t, engine, '/app/', true, 'reduce', false);
    for (const path of ['/app/', '/coaches/', '/performance-tests/', '/']) {
      if (path !== '/app/') await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
      assert.equal(await page.locator('.marketing-header summary, .pt-marketing-menu').count(), 0);
      assert.equal(await page.locator('.marketing-header a[href="/signin"]').count(), 1);
      const tabs = page.locator('.pt-marketing-links a');
      assert.deepEqual(await tabs.locator('.interaction-text-source').allTextContents(),
        ['Players', 'Coaches/Clubs', 'App', 'Performance Tests']);
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 812 });
        const bounds = await tabs.evaluateAll(links => links.map(a => a.getBoundingClientRect().toJSON()));
        assert.ok(bounds.every((r, i) => r.left >= 0 && r.right <= width && r.top === bounds[0].top &&
          r.height >= 44 && (!i || r.left >= bounds[i - 1].right)), JSON.stringify({ path, width, bounds }));
      }
      const footer = page.locator('footer.marketing-footer');
      assert.ok((await footer.boundingBox()).height <= 105, 'The footer fits a single brand row');
      assert.equal(await footer.textContent(), 'POSETEK© 2026 PoseTek');
      assert.equal(await footer.locator('a').count(), 1);
      assert.equal(await footer.locator('a').getAttribute('href'), '/');
      assert.equal(await footer.locator('img').getAttribute('src'), '/brand/posetek-p.svg');
    }
  });
  test(`${engine} header Sign in preserves keyboard activation`, { timeout: 20_000 }, async t => {
    const page = await pageFor(t, engine);
    await page.locator('.pt-marketing-signin').press('Enter');
    await page.waitForURL(origin + '/signin', { waitUntil: 'domcontentloaded' });
  });
}
