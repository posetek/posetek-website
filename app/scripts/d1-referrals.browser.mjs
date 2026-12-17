// Local UI acceptance with synthetic callables; all external traffic is blocked.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = process.env.D1_SCREENSHOTS || '/private/tmp/posetek-d1-browser';
import { mock, html } from './d1-referrals.fixture.mjs';
const demoHtml = html.replace(/<script type="module">[\s\S]*?<\/script>/, '<script type="module" src="/src/pages/admin/views/D1Demo.tsx"></script>');
const server = await createServer({ root, server: { host: '127.0.0.1', port: Number(process.env.D1_PREVIEW_PORT || 0), strictPort: true }, plugins: [{
  name: 'd1-synthetic-callables', enforce: 'pre',
  resolveId(source) { if (/\/lib\/firebase(?:\.ts)?$/.test(source)) return '\0d1-firebase'; },
  load(id) { if (id === '\0d1-firebase') return mock; },
  configureServer(vite) { for (const [route, page] of [['/d1-review', process.argv.includes('--preview') ? demoHtml : html], ['/d1-demo', demoHtml]]) vite.middlewares.use(route, async (req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml(route, page)); }); },
}], optimizeDeps: { include: ['react', 'react-dom/client', 'react-router-dom'] } });
if (process.argv.includes('--preview')) {
  await server.listen();
  console.log(`Synthetic D1 preview: http://127.0.0.1:${server.httpServer.address().port}/d1-review`);
  await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  await server.close();
  process.exit(0);
}
let browser;
try {
  await mkdir(output, { recursive: true });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1200, height: 1000 }, acceptDownloads: true, serviceWorkers: 'block' });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await context.routeWebSocket(/.*/, socket => new URL(socket.url()).hostname === '127.0.0.1' ? socket.connectToServer() : socket.close());
  const page = await context.newPage(), errors = [];
  for (const conflict of ['evidence', 'decision']) {
    const review = await context.newPage();
    await review.goto(`${origin}/d1-review`);
    await review.getByRole('link', { name: 'Review Example Athlete', exact: true }).click();
    await review.getByRole('button', { name: 'Reject recommendation', exact: true }).click();
    await review.getByRole('textbox', { name: 'Reason for rejection' }).fill('Please retest before referral.');
    await review.evaluate(kind => {
      if (kind === 'evidence') window.__d1.pendingEvidence = { 'synthetic-player': 'd'.repeat(64) };
      else window.__d1.record.decisionVersion += 1;
      window.__d1.calls = [];
    }, conflict);
    await review.getByRole('button', { name: 'Confirm rejection', exact: true }).click();
    await review.getByRole('status').filter({ hasText: conflict === 'evidence' ? 'The evidence changed.' : 'The recommendation decision changed.' }).waitFor();
    await review.getByRole('dialog').waitFor({ state: 'hidden', timeout: 5000 });
    await review.getByRole('button', { name: 'Reject recommendation', exact: true }).waitFor();
    const calls = await review.evaluate(() => window.__d1.calls);
    assert.equal(calls.filter(name => name === 'getD1Referral').length, 1, 'A conflict must reload the review once');
    assert.equal(calls.filter(name => name === 'rejectD1Referral').length, 1, 'A conflict must never automatically retry the decision');
    assert.equal(await review.evaluate(() => window.__d1.record.rejection ?? null), null);
    await review.getByRole('button', { name: 'Reject recommendation', exact: true }).click();
    assert.equal(await review.getByRole('textbox', { name: 'Reason for rejection' }).inputValue(), 'Please retest before referral.');
    await review.getByRole('button', { name: 'Confirm rejection', exact: true }).click();
    await review.getByRole('status').filter({ hasText: 'Recommendation rejected.' }).waitFor();
    assert.equal(await review.evaluate(() => window.__d1.record.rejection.reason), 'Please retest before referral.');
    await review.close();
  }
  const conflictPage = await context.newPage();
  await conflictPage.goto(`${origin}/d1-review`);
  const queueApproval = conflictPage.getByRole('button', { name: 'Approve Example Athlete', exact: true });
  await queueApproval.waitFor();
  await conflictPage.evaluate(() => { window.__d1.pendingEvidence = { 'synthetic-player': 'b'.repeat(64) }; window.__d1.calls = []; });
  await queueApproval.click();
  await conflictPage.getByRole('status').filter({ hasText: 'The evidence changed.' }).waitFor();
  await queueApproval.waitFor();
  assert.equal(await conflictPage.evaluate(() => window.__d1.record.evidenceVersion), 'b'.repeat(64));
  assert.equal(await conflictPage.evaluate(() => window.__d1.record.approval), null, 'fresh evidence must be reviewed before approving again');
  assert.deepEqual(await conflictPage.evaluate(() => window.__d1.calls), ['approveD1Referral', 'getD1Referral', 'listD1Referrals']);
  await queueApproval.click();
  await conflictPage.getByRole('status').filter({ hasText: 'Example Athlete approved.' }).waitFor();
  assert.equal(await queueApproval.count(), 0);
  await conflictPage.close();
  const rejectionConflictPage = await context.newPage();
  await rejectionConflictPage.goto(`${origin}/d1-review`);
  await rejectionConflictPage.getByRole('button', { name: 'Reject Example Athlete', exact: true }).click();
  await rejectionConflictPage.getByRole('textbox', { name: 'Reason for rejection' }).fill('Please retest.');
  await rejectionConflictPage.evaluate(() => { window.__d1.pendingEvidence = { 'synthetic-player': 'c'.repeat(64) }; });
  await rejectionConflictPage.getByRole('button', { name: 'Confirm rejection', exact: true }).click();
  await rejectionConflictPage.getByRole('status').filter({ hasText: 'The evidence changed.' }).waitFor();
  assert.equal(await rejectionConflictPage.evaluate(() => window.__d1.record.rejection ?? null), null);
  await rejectionConflictPage.getByRole('button', { name: 'Confirm rejection', exact: true }).click();
  await rejectionConflictPage.getByRole('status').filter({ hasText: 'Example Athlete moved to Decisions.' }).waitFor();
  await rejectionConflictPage.close();

  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
  await page.goto(`${origin}/d1-review`);
  await page.getByRole('link', { name: 'Review Example Athlete', exact: true }).waitFor();
  assert.doesNotMatch(await page.getByRole('region', { name: 'Referral candidates' }).innerText(), /U16 Green|Valley United|15 yrs/);
  assert.equal(await page.getByRole('button', { name: 'Qualifying', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('group', { name: 'Filter athletes' }).getByRole('button').first().innerText(), 'All candidates');
  await page.getByRole('button', { name: 'Qualifying', exact: true }).click();
  assert.equal(await page.getByRole('columnheader', { name: 'Recommendation', exact: true }).count(), 0);
  const refreshCandidates = page.getByRole('button', { name: 'Refresh candidates', exact: true });
  await refreshCandidates.hover();
  assert.equal(await refreshCandidates.getAttribute('title'), 'Refresh candidates');
  await page.evaluate(() => { window.__d1.listDelayMillis = 500; });
  await refreshCandidates.click();
  await page.getByRole('table', { name: 'Loading candidates' }).waitFor();
  assert.equal(await page.locator('.d1-skeleton-row').count(), 6);
  assert.equal(await page.getByRole('columnheader', { name: 'Still needed to qualify' }).count(), 0);
  await page.screenshot({ path: `${output}/players-loading.png`, fullPage: true });
  await page.getByRole('link', { name: 'Review Example Athlete', exact: true }).waitFor();
  assert.equal(await refreshCandidates.getAttribute('title'), null);
  assert.equal(await page.locator('.d1-referral-candidates tbody tr').count(), 4);
  await page.getByRole('button', { name: 'Close to qualifying', exact: true }).click();
  await page.getByRole('table', { name: 'Loading candidates' }).waitFor();
  await page.getByRole('columnheader', { name: 'Still needed to qualify' }).waitFor();
  await page.getByRole('link', { name: 'Review Zoe Davis', exact: true }).waitFor();
  await page.evaluate(() => { window.__d1.listDelayMillis = 0; });
  assert.equal(await page.getByRole('link', { name: 'Review Example Athlete', exact: true }).count(), 0);
  await page.getByRole('columnheader', { name: 'Still needed to qualify' }).waitFor();
  const counts = await page.locator('.d1-referral-needs ul').evaluateAll(lists => lists.map(list => list.children.length));
  assert.deepEqual(counts, [1, 1, 2, 2, 2]);
  assert.match(await page.locator('.d1-referral-candidates').innerText(), /20 full days covered/);
  assert.match(await page.locator('.d1-referral-candidates').innerText(), /3 of 5 meet D1/);
  await page.screenshot({ path: `${output}/close-requirements-desktop.png`, fullPage: true });
  await page.getByRole('button', { name: 'All candidates', exact: true }).click();
  await page.getByRole('link', { name: 'Review Example Athlete', exact: true }).waitFor();
  assert.equal(await page.locator('.d1-referral-candidates tbody tr').count(), 9);
  assert.equal(await page.getByRole('button', { name: 'Next', exact: true }).isDisabled(), true);
  await page.getByRole('link', { name: 'Review Zoe Davis', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Qualifying', exact: true }).click();
  await page.getByRole('link', { name: 'Review Example Athlete', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Previous', exact: true }).isDisabled(), true);
  await page.getByRole('button', { name: 'All candidates', exact: true }).click();
  await page.getByRole('link', { name: 'Review Maya Chen', exact: true }).waitFor();
  await page.screenshot({ path: `${output}/queue-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'candidate queue overflows on a phone');
  const candidateActions = await page.locator('.d1-candidate-actions').first().locator('button').evaluateAll(buttons => buttons.map(button => ({ top: button.getBoundingClientRect().top, left: button.getBoundingClientRect().left })));
  assert.equal(candidateActions[0].top, candidateActions[1].top);
  assert.ok(candidateActions[1].left > candidateActions[0].left);

  await page.screenshot({ path: `${output}/queue-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Review Amara Cole', exact: true }) }).getByText('Qualifying', { exact: true }).click();
  await page.getByRole('heading', { name: 'Amara Cole', exact: true }).waitFor();
  assert.match(await page.locator('.d1-player-context').innerText(), /U16 Green[\s\S]*15 years[\s\S]*Valley United/);
  await page.getByRole('button', { name: 'Accept recommendation', exact: true }).click();
  await page.getByRole('button', { name: 'Download recommendation' }).waitFor();
  await page.getByRole('button', { name: 'Reject recommendation', exact: true }).click();
  const confirmRejection = page.getByRole('button', { name: 'Confirm rejection', exact: true });
  assert.equal(await confirmRejection.isDisabled(), true);
  await page.getByRole('textbox', { name: 'Reason for rejection' }).fill('Needs another match review before referral.');
  await confirmRejection.click();
  await page.getByRole('status').filter({ hasText: 'Recommendation rejected.' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Download recommendation' }).count(), 0);
  await page.getByRole('region', { name: 'Recommendation decision history' }).waitFor();
  assert.match(await page.getByRole('region', { name: 'Recommendation decision history' }).innerText(), /Needs another match review before referral/);
  await page.getByRole('button', { name: 'Return to candidates', exact: true }).click();
  await page.getByRole('button', { name: 'Accept recommendation', exact: true }).click();
  await page.getByRole('button', { name: 'Download recommendation' }).waitFor();
  await page.getByRole('region', { name: 'Recommendation decision history' }).waitFor();
  assert.equal(await page.getByRole('region', { name: 'Recommendation decision history' }).locator('tbody tr').count(), 4);
  await page.locator('.d1-referral-heading').getByRole('link', { name: 'Academy referrals', exact: true }).click();
  await page.getByRole('link', { name: 'Review Example Athlete', exact: true }).click();
  const approve = page.getByRole('button', { name: 'Accept recommendation' });
  await approve.waitFor({ timeout: 15000 }).catch(async error => { console.error(await page.locator('body').innerText()); await page.screenshot({ path: `${output}/failure.png`, fullPage: true }); throw error; });
  assert.equal(await approve.isEnabled(), true);
  const notes = page.getByRole('textbox', { name: 'Notes for the academy' });
  await notes.fill('Strong first touch.');
  await page.getByRole('button', { name: 'Save notes', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Notes saved.' }).waitFor();
  assert.equal(await notes.inputValue(), 'Strong first touch.');
  await notes.fill('Strong first touch.\nPrioritize left-foot finishing.');
  await page.screenshot({ path: `${output}/qualifying-desktop.png`, fullPage: true });
  await approve.focus(); await page.keyboard.press('Enter');
  const download = page.getByRole('button', { name: 'Download recommendation' });
  await download.waitFor();
  await page.evaluate(() => { window.__d1.record.current.status = 'retestDue'; window.__d1.record.current.reason = 'The latest complete assessment is more than 14 days old.'; });
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await page.getByRole('heading', { name: 'Retest due' }).waitFor();
  const saved = page.waitForEvent('download'); await download.click();
  const file = await saved;
  assert.equal(file.suggestedFilename(), 'PoseTek-recommendation.txt');
  assert.equal(await readFile(await file.path(), 'utf8'), 'Example Athlete\n\nTeam: U16 Green\nAge: 15 years\nOrganization: Valley United\n\nPoseTek recommends Example Athlete for academy consideration and investment in their development.\n\nNotes\nStrong first touch.\nPrioritize left-foot finishing.\n');
  for (const action of ['downloadD1Recommendation', 'rejectD1Referral']) {
    const savedNotes = `Notes saved before ${action} fails.`;
    await notes.fill(savedNotes);
    await page.evaluate(name => { window.__d1.failOnce = name; }, action);
    if (action === 'downloadD1Recommendation') await download.click();
    else {
      await page.getByRole('button', { name: 'Reject recommendation', exact: true }).click();
      await page.getByRole('textbox', { name: 'Reason for rejection' }).fill('Needs a further coach review.');
      await confirmRejection.click();
    }
    await page.getByRole('status').filter({ hasText: 'Synthetic service failure.' }).waitFor();
    await notes.waitFor();
    assert.equal(await page.evaluate(() => window.__d1.record.notes), savedNotes);
    assert.equal(await notes.inputValue(), savedNotes, 'saved notes must remain visible after the following action fails');
    if (action === 'rejectD1Referral') {
      await page.getByRole('button', { name: 'Reject recommendation', exact: true }).click();
      assert.equal(await page.getByRole('textbox', { name: 'Reason for rejection' }).inputValue(), 'Needs a further coach review.');
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    }
    await notes.fill(`${savedNotes} Updated.`);
    await page.getByRole('button', { name: 'Save notes', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Notes saved.' }).waitFor();
    assert.equal(await notes.inputValue(), `${savedNotes} Updated.`);
  }
  await notes.fill('Unsaved notes survive a failed save.');
  await page.evaluate(() => { window.__d1.failOnce = 'saveD1ReferralNotes'; });
  await page.getByRole('button', { name: 'Save notes', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Synthetic service failure.' }).waitFor();
  assert.equal(await notes.inputValue(), 'Unsaved notes survive a failed save.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${output}/approved-retest-mobile.png`, fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'page overflows on a phone');
  await page.evaluate(() => { window.__d1.fail = true; });
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Download recommendation' }).count(), 0);
  await page.evaluate(() => { window.__d1.fail = false; window.__d1.record.approval = null; });
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await approve.waitFor(); assert.equal(await approve.isDisabled(), true);
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto(`${origin}/d1-demo`);
  await page.getByRole('heading', { name: 'Academy referrals', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Qualifying', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('link', { name: /^Decisions/ }).click();
  const reviewBadge = page.locator('.admin-workspace__review-count');
  assert.equal(await reviewBadge.innerText(), '4');
  await page.getByRole('group', { name: 'Decision views', exact: true }).waitFor();
  assert.equal(await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'Decisions', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('region', { name: 'Player decisions', exact: true }).waitFor();
  assert.equal(await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'Decisions', exact: true }).innerText(), 'Decisions');
  const decisionReceipts = page.getByRole('region', { name: 'Player decisions' });
  assert.doesNotMatch(await decisionReceipts.innerText(), /U16 Green|Valley United|15 yrs/);
  assert.equal(await decisionReceipts.getByText('By Jordan Lee', { exact: true }).count(), 3);
  assert.equal(await decisionReceipts.locator('time').count(), 3);
  assert.equal(await page.getByRole('region', { name: 'Player decisions' }).locator('tbody tr').count(), 3);
  assert.match(await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link', { name: /^Decisions/ }).innerText(), /3$/);
  assert.equal(await page.getByRole('button', { name: 'Download Sofia Patel', exact: true }).count(), 0);
  assert.equal(await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link').count(), 2);
  assert.equal(await page.getByRole('button', { name: 'Download all', exact: true }).innerText(), 'Download all');
  assert.equal(await page.getByRole('button', { name: 'Download Noah Williams', exact: true }).innerText(), '');
  for (const width of [1200, 768, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const archiveLefts = await page.getByRole('region', { name: 'Player decisions' }).getByRole('button', { name: /^Archive / }).evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().left));
    assert.equal(archiveLefts.length, 3);
    assert.ok(archiveLefts.every(left => Math.abs(left - archiveLefts[0]) < 1), `Archive buttons misaligned at ${width}px`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Decisions overflows at ${width}px`);
  }
  await page.setViewportSize({ width: 1200, height: 1000 });

  await page.getByRole('link', { name: /Candidates Review/ }).click();
  const rejectIcon = page.getByRole('button', { name: 'Reject Example Athlete', exact: true });
  assert.equal(await rejectIcon.innerText(), '');
  assert.equal(await page.getByRole('button', { name: 'Approve Example Athlete', exact: true }).innerText(), '');
  await rejectIcon.click();
  const rejectionDialog = page.getByRole('dialog', { name: 'Reject Example Athlete', exact: true });
  await rejectionDialog.waitFor();
  await page.getByRole('textbox', { name: 'Reason for rejection' }).fill('Draft reason');
  await page.keyboard.press('Escape');
  await rejectionDialog.waitFor({ state: 'hidden' });
  assert.equal(await rejectIcon.evaluate(node => node === document.activeElement), true);
  await rejectIcon.click();
  assert.equal(await page.getByRole('textbox', { name: 'Reason for rejection' }).inputValue(), '');

  await page.getByRole('textbox', { name: 'Reason for rejection' }).fill('Needs another coach review.');
  await page.getByRole('button', { name: 'Confirm rejection', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'moved to Decisions' }).waitFor();
  assert.match(await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link', { name: /^Decisions/ }).innerText(), /4$/);
  assert.equal(await reviewBadge.innerText(), '3');
  assert.equal(await page.getByRole('link', { name: 'Review Example Athlete', exact: true }).count(), 0);
  await page.getByRole('link', { name: /^Decisions/ }).click();
  await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link').filter({ hasText: 'Decisions' }).locator('.demo-count').filter({ hasText: /^4$/ }).waitFor();
  await page.getByRole('button', { name: 'Archive Example Athlete', exact: true }).click();
  await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link').filter({ hasText: 'Decisions' }).locator('.demo-count').filter({ hasText: /^3$/ }).waitFor();
  await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'History', exact: true }).click();
  assert.equal(await page.getByRole('link', { name: 'Noah Williams', exact: true }).count(), 0, 'active approvals must stay out of History');
  assert.equal(await page.getByRole('link', { name: 'Sofia Patel', exact: true }).count(), 0, 'unarchived rejections must stay out of History');
  await page.getByRole('button', { name: 'Return Example Athlete to candidates', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Example Athlete returned to candidates' }).waitFor();
  assert.equal(await reviewBadge.innerText(), '4');
  assert.match(await page.getByRole('region', { name: 'Recommendation decision history' }).innerText(), /Needs another coach review/);
  await page.getByRole('link', { name: /Candidates Review/ }).click();
  await page.getByRole('link', { name: 'Review Example Athlete', exact: true }).waitFor();
  await page.getByRole('link', { name: /^Decisions/ }).click();
  assert.equal(await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'History', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Decisions', exact: true }).click();
  await page.getByRole('region', { name: 'Player decisions', exact: true }).waitFor();
  assert.equal(await page.getByRole('region', { name: 'Player decisions' }).locator('tbody tr').count(), 3);
  assert.match(await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link', { name: /^Decisions/ }).innerText(), /3$/);
  assert.equal(await page.getByRole('button', { name: 'Download Sofia Patel', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Download all', exact: true }).isEnabled(), true);
  await page.getByRole('link', { name: /Candidates Review/ }).click();
  await page.getByRole('button', { name: 'Approve Example Athlete', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Example Athlete approved.' }).waitFor();
  assert.equal(await reviewBadge.innerText(), '3');
  for (const filter of ['Qualifying', 'Close to qualifying', 'All candidates']) {
    await page.getByRole('button', { name: filter, exact: true }).click();
    await page.getByRole('button', { name: 'Refresh candidates', exact: true }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Review Example Athlete', exact: true }).count(), 0);
    assert.equal(await page.getByRole('link', { name: 'Review Noah Williams', exact: true }).count(), 0);
    assert.equal(await page.getByRole('link', { name: 'Review Leo Martinez', exact: true }).count(), 0);
  }
  await page.getByRole('link', { name: /^Decisions/ }).click();
  await page.getByRole('button', { name: 'Download Example Athlete', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Remove approval for Example Athlete', exact: true }).click();
  assert.equal(await reviewBadge.innerText(), '4');
  await page.getByRole('link', { name: /Candidates Review/ }).click();
  await page.getByRole('link', { name: 'Review Example Athlete', exact: true }).waitFor();

  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'demo navigation overflows on a phone');
  await page.getByRole('link', { name: /^Decisions/ }).click();
  await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'History', exact: true }).click();
  assert.equal(await page.getByRole('link', { name: 'Noah Williams', exact: true }).count(), 0);
  await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'Decisions', exact: true }).click();
  await page.getByRole('button', { name: 'Archive Sofia Patel', exact: true }).click();
  await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link').filter({ hasText: 'Decisions' }).locator('.demo-count').filter({ hasText: /^2$/ }).waitFor();
  await page.getByRole('button', { name: 'Archive Noah Williams', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Noah Williams archived.' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Noah Williams', exact: true }).count(), 0);
  await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link').filter({ hasText: 'Decisions' }).locator('.demo-count').filter({ hasText: /^1$/ }).waitFor();
  const activeDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download all', exact: true }).click();
  const activeText = await readFile(await (await activeDownload).path(), 'utf8');
  assert.match(activeText, /Leo Martinez/); assert.doesNotMatch(activeText, /Noah Williams|Sofia Patel/);
  await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'History', exact: true }).click();
  assert.equal(await page.getByRole('group', { name: 'Filter decisions' }).count(), 0);
  const historySearch = page.getByRole('searchbox', { name: 'Search', exact: true });
  await historySearch.fill('  nOaH  ');
  assert.equal(await page.getByRole('region', { name: 'Recommendation decision history' }).locator('tbody tr').count(), 1);
  const historyDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Noah Williams', exact: true }).click();
  assert.match(await readFile(await (await historyDownload).path(), 'utf8'), /Noah Williams/);
  await historySearch.fill('No matching athlete');
  await page.getByText('No decisions match your search.', { exact: true }).waitFor();
  await historySearch.fill('coach review');
  await page.getByRole('link', { name: 'Sofia Patel', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Download/ }).count(), 0);
  await historySearch.fill('Example');
  assert.equal(await page.getByRole('button', { name: 'Download Example Athlete', exact: true }).count(), 0, 'removed approvals must not offer downloads');
  await historySearch.fill('');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'history search overflows on a phone');
  await page.getByRole('link', { name: 'Noah Williams', exact: true }).click();
  const headingDownload = page.getByRole('button', { name: 'Download recommendation', exact: true });
  await headingDownload.waitFor();
  assert.equal(await headingDownload.count(), 1);
  const titleAlignment = await page.locator('.d1-player-title').evaluate(node => {
    const name = node.querySelector('h1').getBoundingClientRect(), button = node.querySelector('button').getBoundingClientRect();
    return { nameRight: name.right, buttonLeft: button.left, nameCenter: name.top + name.height / 2, buttonCenter: button.top + button.height / 2 };
  });
  assert.ok(titleAlignment.buttonLeft > titleAlignment.nameRight);
  assert.ok(Math.abs(titleAlignment.nameCenter - titleAlignment.buttonCenter) < 2);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'player header overflows on a phone');
  await page.getByRole('link', { name: /^Decisions/ }).click();
  await page.getByRole('button', { name: 'Decisions', exact: true }).click();
  await page.getByRole('button', { name: 'Archive Leo Martinez', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Download all', exact: true }).isDisabled(), true);
  await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link').filter({ hasText: 'Decisions' }).locator('.demo-count').filter({ hasText: /^0$/ }).waitFor();
  await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'History', exact: true }).click();
  await page.getByRole('button', { name: 'Download Leo Martinez', exact: true }).waitFor();


  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.getByRole('link', { name: /Candidates Review/ }).click();
  await page.getByRole('button', { name: 'Close to qualifying', exact: true }).click();
  await page.getByRole('link', { name: 'Review Maya Chen', exact: true }).click();
  const overrideAccept = page.getByRole('button', { name: 'Accept recommendation', exact: true });
  assert.equal(await overrideAccept.isDisabled(), true);
  await page.getByRole('checkbox', { name: 'Manual override', exact: true }).check();
  assert.equal(await overrideAccept.isDisabled(), true);
  await page.getByRole('textbox', { name: 'Override reason (required)', exact: true }).fill('  ');
  assert.equal(await overrideAccept.isDisabled(), true);
  await page.getByRole('textbox', { name: 'Override reason (required)', exact: true }).fill('Coach reviewed match readiness.');
  await overrideAccept.click();
  await page.getByRole('button', { name: 'Download recommendation', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Not qualifying', exact: true }).waitFor();
  assert.match(await page.getByRole('region', { name: 'Recommendation decision history' }).innerText(), /Manual override: Coach reviewed match readiness/);
  const overrideFile = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download recommendation', exact: true }).click();
  assert.doesNotMatch(await readFile(await (await overrideFile).path(), 'utf8'), /Coach reviewed|Manual override/);

  await page.goto(`${origin}/d1-demo`);
  await page.getByRole('heading', { name: 'Academy referrals', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Qualifying', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('link', { name: /^Decisions/ }).click();
  await page.getByRole('button', { name: 'Archive all', exact: true }).click();
  await page.getByRole('status').filter({ hasText: '3 athletes archived.' }).waitFor();
  await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link').filter({ hasText: 'Decisions' }).locator('.demo-count').filter({ hasText: /^0$/ }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Archive all', exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Download all', exact: true }).isDisabled(), true);
  assert.equal(await reviewBadge.innerText(), '4', 'archive must not change pending candidates');
  await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'History', exact: true }).click();
  assert.equal(await page.getByRole('region', { name: 'Recommendation decision history' }).locator('tbody tr').count(), 3);
  await page.getByRole('button', { name: 'Download Noah Williams', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Return Sofia Patel to candidates', exact: true }).waitFor();

  // Undo survives navigation and restores the entire archived batch.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Decisions', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Download all', exact: true }).isEnabled(), true);
  assert.equal(await page.getByRole('region', { name: 'Player decisions' }).locator('tbody tr').count(), 3);
  await page.getByRole('button', { name: 'Archive Noah Williams', exact: true }).click();
  await page.getByRole('link', { name: /Candidates Review/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const toast = page.locator('.demo-archive-toast');
  const toastBounds = await toast.boundingBox();
  assert.ok(toastBounds && toastBounds.x >= 0 && toastBounds.x + toastBounds.width <= 390 && toastBounds.y > 650 && toastBounds.y + toastBounds.height <= 844, 'undo popup must fit at the bottom on mobile');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('link', { name: /^Decisions/ }).click();
  await page.getByRole('button', { name: 'Archive Noah Williams', exact: true }).waitFor();
  await page.setViewportSize({ width: 1200, height: 1000 });

  // Recovering a player makes the older archive undo harmless.
  await page.getByRole('button', { name: 'Archive Sofia Patel', exact: true }).click();
  await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'History', exact: true }).click();
  await page.getByRole('button', { name: 'Return Sofia Patel to candidates', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Sofia Patel returned to candidates.' }).waitFor();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Decisions', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Archive Sofia Patel', exact: true }).count(), 0);
  assert.equal(await reviewBadge.innerText(), '5');

  await page.getByRole('button', { name: 'Archive Noah Williams', exact: true }).click();
  await toast.waitFor({ state: 'visible' });
  await toast.waitFor({ state: 'hidden', timeout: 10000 });
  await page.getByRole('navigation', { name: 'Referral workflow' }).getByRole('link').filter({ hasText: 'Decisions' }).locator('.demo-count').filter({ hasText: /^1$/ }).waitFor();
  await page.getByRole('group', { name: 'Decision views' }).getByRole('button', { name: 'History', exact: true }).click();
  await page.getByRole('button', { name: 'Download Noah Williams', exact: true }).waitFor();

  // Each workspace keeps its own filters across navigation, including review pages.
  await page.getByRole('searchbox', { name: 'Search', exact: true }).fill('Noah');
  for (const candidateFilter of ['Qualifying', 'Close to qualifying', 'All candidates']) {
    await page.getByRole('link', { name: /Candidates Review/ }).click();
    await page.getByRole('button', { name: candidateFilter, exact: true }).click();
    await page.getByRole('link', { name: /^Decisions/ }).click();
    assert.equal(await page.getByRole('button', { name: 'History', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByRole('searchbox', { name: 'Search', exact: true }).inputValue(), 'Noah');
    await page.getByRole('button', { name: 'Download Noah Williams', exact: true }).waitFor();
    await page.getByRole('link', { name: /Candidates Review/ }).click();
    assert.equal(await page.getByRole('button', { name: candidateFilter, exact: true }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('link', { name: candidateFilter === 'Close to qualifying' ? 'Review Maya Chen' : 'Review Example Athlete', exact: true }).waitFor();
  }
  await page.getByRole('button', { name: 'Close to qualifying', exact: true }).click();
  await page.getByRole('link', { name: 'Review Maya Chen', exact: true }).click();
  await page.getByRole('link', { name: /Candidates Review/ }).click();
  assert.equal(await page.getByRole('button', { name: 'Close to qualifying', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('link', { name: 'Review Maya Chen', exact: true }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'All candidates', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Qualifying', exact: true }).getAttribute('aria-pressed'), 'true');

  // Sample the actual CSS transitions halfway through, without wall-clock sleeps.
  async function pointerTransition(groupSelector, index, measureGroup = false) {
    return page.evaluate(async ({ groupSelector, index, measureGroup }) => {
      const group = document.querySelector(groupSelector);
      const control = group.querySelectorAll('button, a')[index];
      const target = measureGroup ? group : control;
      const before = getComputedStyle(target, '::before').transform;
      const height = group.getBoundingClientRect().height;
      control.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const animations = group.getAnimations({ subtree: true });
      for (const animation of animations) { animation.pause(); animation.currentTime = 75; }
      const middle = getComputedStyle(target, '::before').transform;
      for (const animation of animations) animation.finish();
      return { before, middle, after: getComputedStyle(target, '::before').transform,
        properties: animations.map(animation => animation.transitionProperty),
        heightStable: group.getBoundingClientRect().height === height };
    }, { groupSelector, index, measureGroup });
  }
  const folderMotion = await pointerTransition('.d1-folder-tabs', 2);
  assert.ok(folderMotion.properties.includes('transform'), 'folder selection must animate');
  assert.notEqual(folderMotion.middle, folderMotion.before);
  assert.notEqual(folderMotion.middle, folderMotion.after);
  assert.ok(folderMotion.heightStable, 'tab motion must not reflow the table');
  await page.getByRole('button', { name: 'All candidates', exact: true }).press('Enter');
  assert.equal(await page.locator('.d1-folder-tabs').getAttribute('data-motion'), 'instant');
  assert.equal(await page.locator('.d1-folder-tabs').evaluate(el => el.getAnimations({ subtree: true }).length), 0);

  const sliderMotion = await pointerTransition('.demo-switch', 1, true);
  assert.ok(sliderMotion.properties.includes('transform'), 'workflow highlight must slide');
  assert.notEqual(sliderMotion.middle, sliderMotion.before);
  assert.notEqual(sliderMotion.middle, sliderMotion.after);
  const decisionMotion = await pointerTransition('.demo-decision-switch', 1);
  assert.ok(decisionMotion.properties.includes('transform'));
  assert.ok(decisionMotion.heightStable);
  await page.getByRole('link', { name: /Candidates Review/ }).press('Enter');
  assert.equal(await page.locator('.demo-switch').getAttribute('data-motion'), 'instant');
  assert.equal(await page.locator('.demo-switch').evaluate(el => el.getAnimations().length), 0);

  // Rapid pointer reversals settle on the latest selection.
  await page.locator('.demo-switch').evaluate(async group => {
    const links = group.querySelectorAll('a');
    for (const index of [1, 0, 1]) {
      links[index].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    await Promise.all(group.getAnimations().map(animation => animation.finished));
  });
  assert.equal(await page.getByRole('link', { name: /^Decisions/ }).getAttribute('aria-current'), 'page');
  for (const width of [1200, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducedSlider = await pointerTransition('.demo-switch', 0, true);
    const reducedFolder = await pointerTransition('.d1-folder-tabs', 2);
    assert.deepEqual(reducedSlider.properties, []);
    assert.deepEqual(reducedFolder.properties, []);
    assert.ok(reducedFolder.heightStable);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole('link', { name: /^Decisions/ }).click();
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  assert.deepEqual(errors, []);
  console.log('Passed: queue approval, notes save and autosave, keyboard approval, retest, download with notes, phone layout, errors and recovery. Synthetic callables only.');
} finally { await browser?.close(); await server.close(); }
