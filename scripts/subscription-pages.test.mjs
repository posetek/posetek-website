import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SUBSCRIPTION_PAGES } from './astro-assets.mjs';
import { createHomepagePreviewServer } from './serve-homepage-preview.mjs';

const publicRoot = new URL('../app/astro/public/', import.meta.url);
const page = path => readFileSync(new URL('.' + path, publicRoot), 'utf8');
const links = html => [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(match => match[1]);
const text = html => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

async function serve(t, marketingRoot) {
  const server = createHomepagePreviewServer({ marketingRoot, referenceRoot: marketingRoot });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

test('every subscription address serves its page, with or without a trailing slash', async t => {
  const base = await serve(t, fileURLToPath(publicRoot));
  for (const path of SUBSCRIPTION_PAGES) {
    const route = path.replace('/index.html', '');
    for (const address of [route, route + '/', path, route + '/?status=cancel&session_id=untrusted']) {
      const response = await fetch(base + address, { redirect: 'error' });
      assert.equal(response.status, 200, address);
      assert.equal(await response.text(), page(path), address);
    }
  }
});

test('a missing subscription page is an error, never the application shell', async t => {
  const base = await serve(t, tmpdir());
  for (const path of SUBSCRIPTION_PAGES) assert.equal((await fetch(base + path.replace('index.html', ''))).status, 404, path);
});

test('hosting sends both address forms to the page before the application fallback', () => {
  const config = readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  for (const path of SUBSCRIPTION_PAGES) {
    const route = path.replace('/index.html', '');
    for (const address of [route, route + '/']) {
      const rule = config.indexOf(`from = "${address}"\n  to = "${path}"\n  status = 200`);
      assert.ok(rule >= 0 && rule < config.indexOf('from = "/*"'), address);
    }
  }
});

test('the payment return page only opens the app and carries no payment details', () => {
  const html = page('/billing/return/index.html');
  assert.deepEqual(links(html), ['posetek://billing/return']);
  assert.match(html, /name="referrer" content="no-referrer"/);
  assert.doesNotMatch(html, /<(?:script|form|iframe)\b|http-equiv="refresh"/i);
});

test('the $0 trial offer highlights the immediate charge for a previously used card', () => {
  const terms = page('/terms/index.html');
  const trial = terms.match(/<dt>7-day free trial<\/dt>\s*<dd>(.*?)<\/dd>/s)?.[1] ?? '';
  assert.match(trial, /\$0 today[^.]*\.\s*<strong>If anyone has used this card for a PoseTek trial, Stripe may charge \$19\.99 USD immediately for the first month\.<\/strong>/);
});

test('the published policies state the 7-day trial and current prices, with no draft wording', () => {
  const terms = text(page('/terms/index.html')), refunds = text(page('/refunds/index.html'));
  for (const policy of [terms, refunds]) {
    assert.match(policy, /7-day (?:free )?trial/);
    assert.doesNotMatch(policy, /\b14\b|draft|not in effect/i);
  }
  assert.match(terms, /When the 7-day trial ends, Stripe charges \$19\.99 USD per month/);
  assert.match(terms, /\$203\.99 USD today, then \$203\.99 each year/);
  assert.match(refunds, /If your club starts paying for your Premium access, we cancel your own plan and refund its unused time\./);
  assert.match(refunds, /This applies to players’ own plans\. Parents and coaches need to cancel theirs, and we don’t refund unused time\./);
  assert.match(refunds, /If you join a club that already pays, cancel your own plan yourself\. We don’t refund its unused time\./);
});

test('policy pages can be indexed and every local link and asset exists', () => {
  for (const path of ['/terms/index.html', '/refunds/index.html']) {
    const html = page(path);
    assert.doesNotMatch(html, /name="robots"|<(?:script|form|iframe|base)\b/i);
    const targets = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(match => match[1]);
    assert.ok(targets.includes('/privacy') && targets.includes(path.includes('terms') ? '/refunds' : '/terms'));
    for (const target of targets.filter(target => target !== '/privacy')) {
      assert.ok([target, target + '/index.html'].some(file => file.includes('.') && existsSync(new URL('.' + file, publicRoot))), target);
    }
  }
});
