import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { dirname, resolve, join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { STATIC_PUBLIC_FILES } from './astro-assets.mjs';
import { fileURLToPath } from 'node:url';
import { createHomepagePreviewServer } from './serve-homepage-preview.mjs';

test('marketing preview keeps the app tour and coaches separate from the application and serves seekable drill media', async () => {
  const directory = await mkdtemp(join(resolve(tmpdir()), 'posetek-marketing-preview-'));
  const marketingRoot = join(directory, 'marketing'), referenceRoot = join(directory, 'reference');
  const put = async (file, value) => { const target = join(directory, file); await mkdir(dirname(target), { recursive: true }); await writeFile(target, value); };
  const server = createHomepagePreviewServer({ marketingRoot, referenceRoot });
  try {
    await put('marketing/index.html', 'Players entry');
    await put('marketing/coaches/index.html', 'Coaches entry');
    await put('marketing/app/index.html', 'App tour');
    await put('marketing/feedback.html', 'Isolated feedback entry');
    await put('marketing/assets/drill.mp4', Buffer.from('0123456789'));
    await put('marketing/_astro/react.12345678.js', 'Astro React island');
    await put('reference/application.html', 'Preserved application');
    await put('reference/marketing/home-navigation.js', 'Preserved navigation bridge');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const [route, expected] of [
      ['/', 'Players entry'], ['/index.html', 'Players entry'],
      ['/coaches', 'Coaches entry'], ['/coaches/', 'Coaches entry'], ['/coaches/index.html', 'Coaches entry'],
      ['/app', 'App tour'], ['/app/', 'App tour'], ['/app/index.html', 'App tour'], ['/app?source=home', 'App tour'],
      ['/application.html', 'Preserved application'], ['/app/other', 'Preserved application'],
      ['/feedback', 'Isolated feedback entry'], ['/feedback/', 'Isolated feedback entry'], ['/feedback.html', 'Isolated feedback entry'],
      ['/admin/organizations', 'Preserved application'], ['/signin', 'Preserved application'],
      ['/marketing/home-navigation.js', 'Preserved navigation bridge'],
      ['/_astro/react.12345678.js', 'Astro React island'],
      ['/profile.html', 'Preserved application'],
    ]) {
      const response = await fetch(base + route);
      assert.equal(response.status, 200, route);
      assert.equal(await response.text(), expected, route);
    }
    await put('reference/player-signin.html', 'Isolated player sign-in');
    await put('reference/_astro/signin.12345678.js', 'Sign-in bundle');
    const report = '/athlete?userType=player&view=stats&screen=report';
    assert.equal(await (await fetch(base + report)).text(), 'Preserved application');
    const signin = await fetch(base + '/signin?returnTo=' + encodeURIComponent(report));
    assert.equal(new URL(signin.url).searchParams.get('returnTo'), report);
    assert.equal(signin.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(await signin.text(), 'Isolated player sign-in');
    assert.equal(await (await fetch(base + '/_astro/signin.12345678.js')).text(), 'Sign-in bundle');
    for (const route of ['/billing/return', '/billing/return/', '/billing/return/index.html']) {
      const missing = await fetch(base + route);
      assert.equal(missing.status, 404, 'Never serve the SPA for a missing billing page');
    }
    const video = await fetch(base + '/marketing/assets/drill.mp4');
    assert.equal(video.status, 200);
    assert.equal(video.headers.get('content-type'), 'video/mp4');
    assert.equal(video.headers.get('accept-ranges'), 'bytes');
    assert.equal(await video.text(), '0123456789');
    for (const [range, expected, contentRange] of [
      ['bytes=2-5', '2345', 'bytes 2-5/10'],
      ['bytes=7-', '789', 'bytes 7-9/10'],
      ['bytes=-3', '789', 'bytes 7-9/10'],
      ['bytes=8-99', '89', 'bytes 8-9/10'],
    ]) {
      const response = await fetch(base + '/marketing/assets/drill.mp4', { headers: { Range: range } });
      assert.equal(response.status, 206, range);
      assert.equal(response.headers.get('content-range'), contentRange, range);
      assert.equal(Number(response.headers.get('content-length')), expected.length, range);
      assert.equal(await response.text(), expected, range);
    }
    const head = await fetch(base + '/marketing/assets/drill.mp4', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), '10');
    assert.equal(await head.text(), '');
    for (const range of ['bytes=20-', 'bytes=8-3', 'bytes=-0', 'bytes=-', 'bytes=0-1,5-6']) {
      const response = await fetch(base + '/marketing/assets/drill.mp4', { headers: { Range: range } });
      assert.equal(response.status, 416, range);
      assert.equal(response.headers.get('content-range'), 'bytes */10', range);
    }
    assert.equal((await fetch(base + '/marketing/assets/missing.mp4')).status, 404);
    assert.equal((await fetch(base + '/coaches', { method: 'POST' })).status, 405);
    await rm(join(marketingRoot, 'app/index.html'));
    assert.equal((await fetch(base + '/app')).status, 404, 'a missing tour must not serve the application');
  } finally {
    await new Promise(resolveClose => server.close(resolveClose));
    assert.equal(dirname(directory), resolve(tmpdir()));
    assert.ok(basename(directory).startsWith('posetek-marketing-preview-'));
    await rm(directory, { recursive: true, force: true });
  }
});

test('Stripe returns serve one static page with a fixed manual link into PoseTek', async t => {
  assert.ok(STATIC_PUBLIC_FILES.includes('/billing/return/index.html'));
  const marketingRoot = fileURLToPath(new URL('../app/astro/public/', import.meta.url));
  const server = createHomepagePreviewServer({ marketingRoot });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const staticPage = await readFile(join(marketingRoot, 'billing/return/index.html'), 'utf8');
  for (const path of [
    '/billing/return/',
    '/billing/return?status=cancel',
    '/billing/return/index.html?session_id=untrusted',
    '/billing/return/?status=success&session_id=untrusted',
    '/billing/return/?source=portal&returnTo=https%3A%2F%2Foutside.example',
  ]) {
    const response = await fetch(base + path, { redirect: 'error' });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/html/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    const html = await response.text();
    assert.equal(html, staticPage, 'Checkout and portal parameters cannot change the return page');
    assert.deepEqual([...html.matchAll(/<a\s+href="([^"]+)"/g)].map(m => m[1]), ['posetek://billing/return']);
    assert.match(html, />Open PoseTek<\/a>/);
    assert.match(html, /automatically checks your subscription/i);
    assert.match(html, /open PoseTek from your iPhone’s Home Screen/i);
    assert.doesNotMatch(html, /Refresh access/i);
    assert.match(html, /name="referrer" content="no-referrer"/);
    assert.doesNotMatch(html, /<script|<form|<iframe|http-equiv="refresh"|\son\w+=|untrusted|session_id|status=cancel/i);
  }
});
