// Run against loopback Vite. Only the synthetic fixture changes state, in memory.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { installDirectoryFixture } from './admin-lightning-fixture.mjs';

const base = new URL(process.env.POSETEK_ADMIN_PREVIEW_URL || 'http://127.0.0.1:4195');
assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname), 'Use loopback Vite only.');
const out = process.env.ADMIN_SUBSCRIPTIONS_ARTIFACTS || await mkdtemp(join(tmpdir(), 'admin-subscriptions-'));
await mkdir(out, { recursive: true });
const engine = process.env.ADMIN_SUBSCRIPTIONS_ENGINE || 'chromium';
assert.ok(['chromium', 'webkit'].includes(engine));

// Runs inside the disposable browser. Model a protected paid player and a
// concurrent edit so retrying a stale write without rereading cannot pass.
function subscriptionsFixture(testRecovery) {
  const records = new Map();
  const state = window.fixtureSubscriptions = { reads: 0, writes: [], httpsCallable, records, lookup };
  async function lookup(players, cursor) {
    if (cursor === 'synthetic-2') return { players: players.filter(p => p.id === 'synthetic-36'), truncated: false };
    return { players: players.filter(p => p.id === 'synthetic-2'), truncated: true, nextCursor: 'synthetic-2' };
  }
  const revision = () => (state.writes.length + 1).toString(16).padStart(64, '0');
  function httpsCallable(name) {
    return async input => {
      if (name === 'getAdminPlayerSubscriptions') {
        state.reads++;
        if (testRecovery && state.reads === 1) throw Error('Synthetic read failure');
        const players = input.playerIds.map(playerId => {
          const paid = playerId === 'synthetic-6', expiring = playerId === 'synthetic-8';
          if (!records.has(playerId)) records.set(playerId, {
            playerId, organizationId: 'northfield', teamId: playerId === 'synthetic-4' ? 'summit' : 'harbor',
            status: paid ? 'active' : expiring ? 'complimentary' : 'free', tier: paid || expiring ? 'full' : 'free',
            ...(paid && { planInterval: 'month' }),
            untilMillis: paid || expiring ? Date.UTC(2032, 4, 15, 12) : null, revision: paid ? null : revision(),
          });
          return records.get(playerId);
        });
        return { data: { players } };
      }
      if (name !== 'updateAdminPlayerSubscriptions') throw Error('Unexpected callable ' + name);
      state.writes.push(input);
      const grant = input.action === 'grant';
      for (const { playerId, revision } of input.players) {
        const record = records.get(playerId);
        if (record.status !== (grant ? 'free' : 'complimentary') || revision !== record.revision) {
          throw Error('Ineligible player or stale revision');
        }
      }
      if (state.blocked) throw Object.assign(Error('Synthetic Stripe conflict'), {
        details: { reason: 'stripe-billing', playerId: input.players[0].playerId },
      });
      if (testRecovery && state.writes.length === 1) {
        const id = input.players[0].playerId;
        records.set(id, { ...records.get(id), revision: revision() });
        throw Object.assign(Error('Synthetic concurrent edit'), { code: 'functions/aborted' });
      }
      const players = input.players.map(({ playerId }) => {
        const row = { ...records.get(playerId), status: grant ? 'complimentary' : 'free', tier: grant ? 'full' : 'free',
          untilMillis: null, revision: revision() };
        records.set(playerId, row);
        return row;
      });
      return { data: { players } };
    };
  }
}

async function exercise(browser, width) {
  const mobile = width === 390;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 1000 },
    serviceWorkers: 'block', hasTouch: mobile, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const capture = name => page.screenshot({ path: join(out, engine + '-' + width + '-' + name + '.png') });
  const activate = target => mobile ? target.tap() : target.click();
  const check = name => page.getByRole('checkbox', { name: 'Select ' + name, exact: true });
  const first = check('Alexandria-Catherine Montgomery de la Cruz-Wellington');
  const second = check('Avery Rivera');
  const expiring = check('Cameron Stone'), free = check('Avery Brooks');
  const details = checkbox => page.locator('.subscription-list li').filter({ has: checkbox }).innerText();
  const review = page.getByRole('button', { name: /^Review/ });
  const dialog = page.getByRole('dialog');
  const selectedPlan = name => dialog.getByRole('listitem').filter({ hasText: name }).innerText();
  const give = dialog.getByRole('button', { name: 'Give Full access', exact: true });
  const remove = dialog.getByRole('button', { name: 'Remove', exact: true });
  const writes = () => page.evaluate(() => window.fixtureSubscriptions.writes.map(({ action, players }) =>
    [action, players.map(row => row.playerId).sort()]));
  const grant = ['grant', ['synthetic-12', 'synthetic-2']];
  try {
    await installDirectoryFixture(page);
    await page.addInitScript(subscriptionsFixture, !mobile);
    await page.routeWebSocket('**/*', socket => socket.close());
    await page.route('**/*', route => {
      const req = route.request();
      if (new URL(req.url()).origin !== base.origin || !['GET', 'HEAD'].includes(req.method())) return route.abort();
      return route.fallback();
    });
    await page.goto(new URL('/admin/accounts?orgId=northfield&teamId=harbor', base).href);
    await page.locator('.admin-track-notes .directory-player-name').first().waitFor();
    assert.equal(await page.evaluate(() => window.fixtureSubscriptions.reads), 0);
    await activate(page.getByRole('tab', { name: 'Subscriptions', exact: true }));
    await page.waitForURL(url => url.searchParams.get('directoryTab') === 'subscriptions');
    if (!mobile) await activate(page.getByRole('button', { name: 'Retry', exact: true }));
    await first.waitFor();
    assert.equal(await page.getByRole('combobox', { name: 'Action' }).count(), 0);
    const paid = check('Casey Stone');
    assert.match(await details(paid), /Monthly/);
    assert.match(await details(paid), /Renews.*2032/s);
    assert.match(await details(expiring), /Expires.*2032/s);
    assert.equal(await paid.isDisabled(), true, 'Paid access must stay protected.');
    assert.equal(await check('Taylor Stone').isDisabled(), true, 'Moved players must stay protected.');
    assert.equal(await page.getByRole('link', { name: 'Manage paid plans in Stripe' }).getAttribute('href'),
      'https://dashboard.stripe.com/subscriptions');
    await activate(page.getByRole('checkbox', { name: 'Select page', exact: true }));
    assert.ok(await first.isChecked() && await expiring.isChecked() && !await paid.isChecked() && !await check('Taylor Stone').isChecked());
    if (!mobile) {
      await activate(review);
      await dialog.waitFor();
      await page.keyboard.press('Tab');
      const list = dialog.getByRole('list', { name: 'Selected players' });
      assert.ok(await list.evaluate(node => document.activeElement === node));
      await page.keyboard.press('End');
      await page.waitForFunction(() => {
        const el = document.querySelector('.subscription-review');
        return el.scrollHeight > el.clientHeight && el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      });
      await page.keyboard.press('Escape');
    }
    await activate(page.getByRole('button', { name: 'Clear', exact: true }));
    assert.equal(await review.isDisabled(), true);
    await activate(first);
    const search = page.getByRole('searchbox', { name: 'Find a player' });
    await search.fill('Avery Rivera');
    await first.waitFor({ state: 'hidden' });
    await activate(second);
    await search.fill('');
    await first.waitFor();
    assert.ok(await first.isChecked() && await second.isChecked(), 'Search preserves selected players.');
    await review.scrollIntoViewIfNeeded();
    await capture('selected');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await activate(review);
    await give.waitFor();
    assert.ok(await give.isEnabled() && await remove.isDisabled(), 'Only Free players selected.');
    assert.match(await dialog.innerText(), /Alexandria-Catherine/);
    assert.match(await dialog.innerText(), /Avery Rivera/);
    await capture('review');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(await writes(), [], 'Review and cancellation must never save.');
    if (!mobile) {
      const reads = await page.evaluate(() => window.fixtureSubscriptions.reads);
      await activate(review);
      await activate(give);
      await page.getByRole('alert').filter({ hasText: 'A selected account changed.' }).waitFor();
      await page.waitForFunction(previous => window.fixtureSubscriptions.reads > previous, reads);
      await first.waitFor();
      assert.equal(await first.isChecked(), false, 'A conflict requires fresh selection.');
      assert.deepEqual(await writes(), [grant]);
      await activate(first);
      await activate(second);
    }
    await activate(expiring);
    await activate(review);
    assert.ok(await give.isEnabled() && await remove.isEnabled());
    assert.match(await selectedPlan('Cameron Stone'), /Expires.*2032/s);
    await capture('mixed-grant');
    await activate(give);
    const granted = page.getByRole('status').filter({ hasText: 'Gave Full access to 2 players.' });
    await granted.waitFor();
    await granted.scrollIntoViewIfNeeded();
    await first.waitFor();
    assert.match(await details(first), /No expiry/);
    assert.match(await details(second), /No expiry/);
    assert.match(await details(expiring), /Expires.*2032/s);
    assert.ok(await review.isDisabled() && !await expiring.isChecked(), 'Grant clears the whole selection.');
    await capture('confirmed');
    await activate(first);
    await activate(free);
    await activate(review);
    assert.ok(await give.isEnabled() && await remove.isEnabled());
    assert.match(await selectedPlan('Alexandria-Catherine'), /No expiry/);
    await capture('mixed-remove');
    await activate(remove);
    await page.getByRole('status').filter({ hasText: 'Removed complimentary access for 1 player.' }).waitFor();
    assert.match(await details(first), /Free/);
    assert.match(await details(second), /No expiry/);
    assert.ok(await review.isDisabled() && !await free.isChecked(), 'Remove clears the whole selection.');
    assert.deepEqual(await writes(), [...(mobile ? [] : [grant]), grant, ['remove', ['synthetic-2']]]);
    await activate(second);
    await page.evaluate(() => { window.fixtureSubscriptions.blocked = true; });
    await activate(review);
    assert.ok(await give.isDisabled() && await remove.isEnabled(), 'Only complimentary access selected.');
    await activate(remove);
    await page.getByRole('alert').filter({ hasText: 'Stripe found a subscription or open checkout for Avery Rivera.' }).waitFor();
    await activate(second);
    await search.fill('Alexandria');
    await second.waitFor({ state: 'hidden' });
    await first.waitFor();
    await page.evaluate(() => {
      const records = window.fixtureSubscriptions.records;
      records.set('synthetic-12', { ...records.get('synthetic-12'), status: 'active', revision: null });
    });
    await search.fill('');
    await page.getByRole('alert').filter({ hasText: 'removed from your selection' }).waitFor();
    assert.ok(await second.isDisabled() && !await second.isChecked() && await review.isDisabled());
    if (!mobile) {
      await activate(first);
      await activate(page.getByRole('button', { name: 'All organizations', exact: true }));
      const more = page.getByRole('button', { name: 'Load more', exact: true });
      await more.waitFor();
      assert.ok(await review.isDisabled(), 'Changing scope clears review.');
      await activate(first);
      await search.fill('Avery Brooks');
      await page.getByText('No players match this search.').waitFor();
      await activate(more);
      await activate(check('Avery Brooks'));
      await activate(review);
      assert.match(await dialog.innerText(), /Alexandria-Catherine/);
      assert.match(await dialog.innerText(), /Avery Brooks/);
      await activate(dialog.getByRole('button', { name: 'Cancel' }));
    }
    assert.deepEqual(errors, []);
    console.log('PASS', engine, width, out);
  } catch (error) {
    await capture('failure').catch(() => {});
    console.error('FAIL', engine, width, out, errors);
    throw error;
  } finally {
    await context.close();
  }
}

const browser = await (engine === 'webkit' ? webkit : chromium).launch();
try {
  for (const width of [390, 1440]) await exercise(browser, width);
} finally {
  await browser.close();
}
