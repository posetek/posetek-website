import assert from 'node:assert/strict';
import test from 'node:test';
import { checkShortsTunnel } from './check-shorts-tunnel.mjs';

const shell = '<title>Shorts · PoseTek</title><script defer src="/desk.js"></script><button id="queue-nav">';
const denied = { error: 'Sign in with an unused invite code.' };

function fixture(path, { body, status, cache = 'no-store', type, headers = {} } = {}) {
  const root = path === '/';
  return new Response(body ?? (root ? shell : JSON.stringify(denied)), {
    status: status ?? (root ? 200 : 401),
    headers: {
      'Cache-Control': cache,
      'Content-Type': type ?? (root ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8'),
      ...headers,
    },
  });
}

test('only requests the three fixed Shorts routes without credentials, caching or redirects', async () => {
  const calls = [];
  await checkShortsTunnel(async (url, options) => {
    calls.push({ url, options });
    return fixture(new URL(url).pathname, { cache: 'private, no-store' });
  });
  assert.deepEqual(calls.map(call => call.url), [
    'https://shorts.posetek.net/', 'https://shorts.posetek.net/state', 'https://shorts.posetek.net/library',
  ]);
  for (const { options } of calls) {
    assert.equal(options.method, 'GET');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers, undefined);
    assert.equal(options.body, undefined);
    assert.ok(options.signal instanceof AbortSignal);
  }
});

for (const [reason, route, overrides] of [
  ['main website fallback', '/', { body: '<title>PoseTek</title>' }],
  ['redirect', '/', { status: 302, headers: { Location: 'https://secret.invalid/' } }],
  ['cacheable shell', '/', { cache: 'public' }],
  ['oversized shell', '/', { body: shell + 'x'.repeat(65536) }],
  ['unprotected state', '/state', { status: 200, body: '{"account":"secret"}' }],
  ['unprotected library', '/library', { status: 200, body: '{"videos":["secret"]}' }],
  ['generic gateway error', '/state', { body: '{"error":"Unauthorized"}' }],
  ['login page', '/library', { type: 'text/html' }],
  ['cacheable sign-in error', '/library', { cache: 'no-store-stale' }],
  ['extra fields', '/state', { body: JSON.stringify({ ...denied, token: 'secret' }) }],
  ['malformed JSON', '/library', { body: 'secret' }],
]) {
  test(`rejects ${reason} without printing response details`, async () => {
    await assert.rejects(checkShortsTunnel(async url => {
      const path = new URL(url).pathname;
      return fixture(path, path === route ? overrides : {});
    }), error => error.message.includes(`failed at ${route}`) && !error.message.includes('secret'));
  });
}

test('suppresses private transport error details', async () => {
  await assert.rejects(checkShortsTunnel(async () => {
    throw new Error('https://secret.invalid/#join=secret');
  }), { message: 'Shorts check failed at /. Could not read the expected response.' });
});
