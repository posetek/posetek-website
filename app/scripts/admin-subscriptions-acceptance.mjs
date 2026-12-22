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
  const state = window.fixtureSubscriptions = { reads: 0, writes: [], clientCalls: [], httpsCallable, records, lookup };
  const group = { groupId: 'existing', label: 'Other existing clients', count: 5, untilMillis: Date.UTC(2100, 0, 1), revision: 'd'.repeat(64) };
  const counts = {
    accounts: 29, byKind: { club: 12, coach: 9, 'legacy-premium': 5, existing: 3 },
    clubGroups: 4, coachGroups: 2, clubsToMarkPaid: 2, alreadyPlanned: 7, liveSubscriptions: 8, skippedNotSignIn: 1,
    cutoffMillis: null, completedApply: false, completedAtMillis: null, completedCutoffMillis: null,
    narrowedToNewerThanCompletedCutoff: false, accountsLeftOut: 0, accountsUnknownCreation: 0,
    clubsLeftOut: 0, clubsUnknownCreation: 0, accountsEligibleLater: 0, clubsEligibleLater: 0, checksLinkedStripe: true,
  };
  let planHash;
  async function lookup(players, cursor) {
    if (cursor === 'synthetic-2') return { players: players.filter(p => p.id === 'synthetic-36'), truncated: false };
    return { players: players.filter(p => p.id === 'synthetic-2'), truncated: true, nextCursor: 'synthetic-2' };
  }
  const revision = () => (state.writes.length + 1).toString(16).padStart(64, '0');
  function httpsCallable(name) {
    return async input => {
      if (['listGroupPlans', 'setGroupPlan', 'planExistingClients'].includes(name)) state.clientCalls.push([name, input]);
      if (name === 'listGroupPlans') return { data: { groups: [{ ...group }] } };
      if (name === 'setGroupPlan') {
        group.untilMillis = input.untilMillis;
        group.revision = 'e'.repeat(64);
        return { data: { updated: group.count, clubUpdated: false } };
      }
      if (name === 'planExistingClients') {
        if (!input.apply) {
          planHash = (planHash ? 'b' : 'a').repeat(64);
          return { data: { mode: 'dry-run', planHash, ...counts } };
        }
        if (!planHash || input.planHash !== planHash) throw Error('Stale launch preview');
        return { data: { mode: 'apply', planHash, ...counts, written: counts.accounts + counts.clubsToMarkPaid } };
      }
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
          untilMillis: input.untilMillis ?? null, revision: revision() };
        records.set(playerId, row);
        return row;
      });
      return { data: { players } };
    };
  }
}

async function existingClients(page, mobile, activate, capture) {
  const open = page.getByRole('button', { name: 'Existing clients', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Existing clients', exact: true });
  const button = name => dialog.getByRole('button', { name, exact: true });
  const radio = name => dialog.getByRole('radio', { name, exact: true });
  const calls = name => page.evaluate(key => window.fixtureSubscriptions.clientCalls
    .filter(([method]) => method === key).map(([, input]) => input), name);
  const cancel = async () => {
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
  };
  assert.deepEqual(await calls('listGroupPlans'), []);
  await activate(open);
  await dialog.getByRole('combobox', { name: 'Group', exact: true }).selectOption('existing');
  assert.deepEqual(await calls('listGroupPlans'), [{}]);
  assert.ok(await radio('No expiry').isChecked());
  let untilMillis = 0;
  if (mobile) {
    await activate(radio('End now'));
  } else {
    await activate(radio('Set expiry date'));
    await dialog.getByLabel('Expiry date', { exact: true }).fill('2034-09-10');
    untilMillis = await page.evaluate(() => new Date(2034, 8, 10, 23, 59, 59, 999).getTime());
  }
  await activate(button('Review group'));
  await button('Update group').waitFor();
  assert.match(await dialog.innerText(), /Other existing clients/);
  assert.match(await dialog.innerText(), /\b5\b/);
  assert.deepEqual(await calls('setGroupPlan'), []);
  await capture('group-review');
  await activate(button('Update group'));
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await calls('setGroupPlan'), [{ groupId: 'existing', untilMillis, expectedCount: 5, revision: 'd'.repeat(64) }]);

  // Cancel one reviewed preview and apply a fresh one with a different plan hash.
  const confirm = dialog.getByRole('checkbox', { name: 'I reviewed the counts', exact: true });
  const apply = button('Apply access');
  for (const attempt of [1, 2]) {
    await activate(open);
    await activate(button('Launch setup'));
    await activate(button('Preview access'));
    await confirm.waitFor();
    const summary = (await dialog.innerText()).replace(/\s+/g, ' ');
    for (const [label, value] of [['Club members', 12], ['Independent coaches and players', 9], ['Legacy premium', 5], ['Other existing clients', 3]]) {
      assert.match(summary, new RegExp('(?:' + label + ' *' + value + '\\b|\\b' + value + ' *' + label + ')', 'i'));
    }
    assert.doesNotMatch(summary, /Alexandria-Catherine|Avery Rivera|synthetic-|@example\.test|[a-f0-9]{64}/);
    assert.ok(await radio('No expiry').isHidden() && await radio('Set expiry date').isHidden());
    assert.equal(await dialog.locator('input[type=date]').count(), 0);
    assert.ok(!await confirm.isChecked() && await apply.isDisabled());
    await activate(confirm);
    assert.ok(await apply.isEnabled());
    assert.deepEqual(await calls('planExistingClients'), Array.from({ length: attempt }, () => ({})));
    if (attempt === 1) await cancel();
  }
  await capture('launch-preview');
  await activate(apply);
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await calls('planExistingClients'), [{}, {}, { apply: true, planHash: 'b'.repeat(64) }]);
}

async function exercise(browser, width) {
  const mobile = width === 390;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 1000 },
    timezoneId: mobile ? 'America/Los_Angeles' : 'Asia/Tokyo',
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
  const noExpiry = dialog.getByRole('radio', { name: 'No expiry', exact: true });
  const setExpiry = dialog.getByRole('radio', { name: 'Set expiry date', exact: true });
  const date = dialog.getByLabel('Expiry date', { exact: true });
  const writes = () => page.evaluate(() => window.fixtureSubscriptions.writes.map(({ action, players, ...options }) =>
    [action, players.map(row => row.playerId).sort(), options]));
  const grantIds = ['synthetic-12', 'synthetic-2'];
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
    await existingClients(page, mobile, activate, capture);
    assert.deepEqual(await writes(), [], 'Existing client actions must not submit individual changes.');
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
    assert.ok(await noExpiry.isChecked());
    await capture('review');
    await activate(setExpiry);
    assert.equal(await date.getAttribute('type'), 'date');
    assert.equal(await date.inputValue(), '');
    assert.ok(await give.isDisabled(), 'A blank expiry cannot be saved.');
    await date.fill('2000-01-01');
    assert.ok(await give.isDisabled(), 'A past date cannot be saved.');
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
      assert.deepEqual(await writes(), [['grant', grantIds, {}]]);
      await activate(first);
      await activate(second);
    }
    await activate(expiring);
    await activate(review);
    assert.ok(await give.isEnabled() && await remove.isEnabled());
    assert.match(await selectedPlan('Cameron Stone'), /Expires.*2032/s);
    assert.ok(await noExpiry.isChecked(), 'A new review starts with no expiry.');
    await activate(setExpiry);
    assert.equal(await date.inputValue(), '');
    await date.fill('2033-05-17');
    const untilMillis = await page.evaluate(() => new Date(2033, 4, 17, 23, 59, 59, 999).getTime());
    await capture('mixed-grant');
    await activate(give);
    const granted = page.getByRole('status').filter({ hasText: 'Gave Full access to 2 players' });
    await granted.waitFor();
    await granted.scrollIntoViewIfNeeded();
    await first.waitFor();
    assert.match(await details(first), /Expires May 17, 2033/);
    assert.match(await details(second), /Expires May 17, 2033/);
    assert.match(await details(expiring), /Expires.*2032/s);
    assert.ok(await review.isDisabled() && !await expiring.isChecked(), 'Grant clears the whole selection.');
    await capture('confirmed');
    await activate(first);
    await activate(free);
    await activate(review);
    assert.ok(await give.isEnabled() && await remove.isEnabled());
    assert.match(await selectedPlan('Alexandria-Catherine'), /Expires May 17, 2033/);
    assert.ok(await noExpiry.isChecked());
    await activate(setExpiry);
    await date.fill('2033-06-01');
    await capture('mixed-remove');
    await activate(remove);
    await page.getByRole('status').filter({ hasText: 'Removed complimentary access for 1 player.' }).waitFor();
    assert.match(await details(first), /Free/);
    assert.match(await details(second), /Expires May 17, 2033/);
    assert.ok(await review.isDisabled() && !await free.isChecked(), 'Remove clears the whole selection.');
    await activate(free);
    await activate(review);
    await activate(setExpiry);
    await date.fill('2033-05-17');
    await activate(noExpiry);
    await activate(give);
    await page.getByRole('status').filter({ hasText: 'Gave Full access to 1 player' }).waitFor();
    assert.match(await details(free), /No expiry/);
    assert.deepEqual(await writes(), [
      ...(mobile ? [] : [['grant', grantIds, {}]]),
      ['grant', grantIds, { untilMillis }], ['remove', ['synthetic-2'], {}], ['grant', ['synthetic-36'], {}],
    ]);
    await activate(second);
    await page.evaluate(() => { window.fixtureSubscriptions.blocked = true; });
    await activate(review);
    assert.ok(await give.isDisabled() && await remove.isEnabled(), 'Only complimentary access selected.');
    assert.ok(await noExpiry.isHidden() && await setExpiry.isHidden() && await date.isHidden());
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
      assert.match(await selectedPlan('Avery Brooks'), /No expiry/);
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
