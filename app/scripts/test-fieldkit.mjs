// Run after build:fieldkit. Both entry points run in offline Chromium pages.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { chromium } from 'playwright'
import { build } from 'vite'

const appRoot = fileURLToPath(new URL('../', import.meta.url))
const browserBundle = fileURLToPath(new URL('../../artifacts/fieldkit/fieldkit.js', import.meta.url))
const consumerEntry = fileURLToPath(new URL('../tests/fieldkit/mount.js', import.meta.url))
let browser

before(async () => {
  browser = await chromium.launch()
})
after(async () => browser?.close())

async function testPage(t, markup = '') {
  const page = await browser.newPage({ offline: true })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [], 'uncaught browser errors')
  })
  await page.setContent('<!doctype html><html lang="en"><title>Fieldkit test</title><body>' + markup + '</body></html>')
  return page
}

async function browserElements(t, markup) {
  const page = await testPage(t, markup)
  await page.addScriptTag({ path: browserBundle })
  return page
}

test('built radios skip disabled choices and emit one change across the shadow root', async t => {
  const options = JSON.stringify([
    { value: 'a', label: 'Week' },
    { value: 'x', label: 'Archived', disabled: true },
    { value: 'b', label: 'Month' },
  ])
  const page = await browserElements(t, `
    <pt-segment-control id="current" label="Current period" value="a" options='${options}'></pt-segment-control>
    <pt-segment-control id="compare" label="Comparison period" value="a" options='${options}'></pt-segment-control>
  `)
  // A second embed must leave the original registrations and instances intact.
  await page.addScriptTag({ path: browserBundle })
  await page.evaluate(() => {
    window.changes = []
    document.addEventListener('pt-change', event => window.changes.push([event.target.id, event.detail.value]))
  })
  const group = page.getByRole('group', { name: 'Current period' })
  const week = group.getByRole('radio', { name: 'Week' })
  const month = group.getByRole('radio', { name: 'Month' })
  await week.focus()
  await page.keyboard.press('ArrowRight')
  assert.ok(await month.isChecked())
  assert.ok(await group.getByRole('radio', { name: 'Archived' }).isDisabled())
  assert.ok(await page.getByRole('group', { name: 'Comparison period' }).getByRole('radio', { name: 'Week' }).isChecked())
  assert.deepEqual(await page.evaluate(() => window.changes), [['current', 'b']])
  assert.equal(await page.locator('#current').evaluate(el => el.value), 'b')
  await page.locator('#current').evaluate(el => { el.value = 'a' })
  assert.ok(await week.isChecked())
  assert.deepEqual(await page.evaluate(() => window.changes), [['current', 'b']])
})

test('built fields keep hint, error, label, value and event local to each instance', async t => {
  const page = await browserElements(t, `
    <pt-text-field id="note" label="Session note" hint="Use one sentence" error="Add a note"></pt-text-field>
    <pt-text-field label="Coach note" hint="Staff only"></pt-text-field>
  `)
  await page.evaluate(() => {
    window.changes = []
    document.addEventListener('pt-change', event => window.changes.push([event.target.id, event.detail.value]))
  })
  const input = page.getByRole('textbox', { name: 'Session note' })
  assert.equal(await input.getAttribute('aria-invalid'), 'true')
  const descriptions = field => field.evaluate(el => (el.getAttribute('aria-describedby') || '')
    .split(/\s+/).filter(Boolean).map(id => el.getRootNode().getElementById(id)?.textContent))
  assert.deepEqual(await descriptions(input), ['Use one sentence', 'Add a note'])
  assert.deepEqual(await descriptions(page.getByLabel('Coach note')), ['Staff only'])
  await input.fill('Completed')
  assert.deepEqual(await page.evaluate(() => window.changes), [['note', 'Completed']])
  assert.equal(await page.locator('#note').evaluate(el => el.value), 'Completed')
  await page.locator('#note').evaluate(el => { el.removeAttribute('error'); el.value = 'Updated' })
  assert.equal(await input.inputValue(), 'Updated')
  assert.equal(await input.getAttribute('aria-invalid'), null)
  assert.deepEqual(await descriptions(input), ['Use one sentence'])
})

test('built actions preserve their label while busy, and disclosures support Space and Enter', async t => {
  const page = await browserElements(t, `
    <pt-action-button id="save" label="Save session"></pt-action-button>
    <pt-disclosure id="details" summary="Session details" description="Reviewed by staff"></pt-disclosure>
  `)
  await page.evaluate(() => {
    window.clicks = 0
    document.querySelector('#save').addEventListener('click', () => window.clicks++)
  })
  const button = page.getByRole('button', { name: 'Save session' })
  await button.focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => window.clicks), 1)
  await page.locator('#save').evaluate(el => { el.busy = true })
  assert.ok(await button.isDisabled())
  assert.equal(await button.getAttribute('aria-busy'), 'true')
  await button.evaluate(el => el.click())
  assert.equal(await page.evaluate(() => window.clicks), 1)
  await page.locator('#save').evaluate(el => { el.busy = false; el.disabled = true })
  assert.ok(await button.isDisabled())
  assert.equal(await button.getAttribute('aria-busy'), null)
  const summary = page.getByText('Session details', { exact: true })
  await summary.focus()
  await page.keyboard.press('Space')
  await page.getByText('Reviewed by staff').waitFor()
  await page.waitForFunction(() => document.querySelector('#details').open)
  await page.keyboard.press('Enter')
  await page.getByText('Reviewed by staff').waitFor({ state: 'hidden' })
  await page.waitForFunction(() => !document.querySelector('#details').open)
})

test('built readouts distinguish progress, zero and missing measurements', async t => {
  const page = await browserElements(t, `
    <pt-progress-meter id="sync" label="Upload" max="8"></pt-progress-meter>
    <pt-metric-readout id="metric" label="Distance" unit="m"></pt-metric-readout>
    <pt-status-tag label="Review needed" tone="error"></pt-status-tag>
  `)
  const progress = page.getByRole('progressbar', { name: 'Upload' })
  assert.equal(await progress.getAttribute('value'), null)
  assert.equal(await progress.evaluate(el => el.position), -1)
  await page.locator('#sync').evaluate(el => { el.value = 0 })
  assert.equal(await progress.evaluate(el => el.position), 0)
  await page.locator('#sync').evaluate(el => { el.value = 3 })
  assert.equal(await progress.evaluate(el => el.position), 3 / 8)
  await page.locator('#sync').evaluate(el => { el.value = 12 })
  assert.equal(await progress.evaluate(el => el.position), 1)
  const metric = page.locator('#metric').getByRole('definition')
  assert.match(await metric.innerText(), /No measurement/)
  await page.locator('#metric').evaluate(el => { el.value = 0 })
  assert.equal((await metric.innerText()).trim(), '0 m')
  assert.ok(await page.locator('pt-status-tag').getByText('Review needed').isVisible())
})

test('ordinary Svelte imports bind both ways and each user change calls its callback once', async t => {
  const result = await build({
    root: appRoot,
    configFile: false,
    logLevel: 'error',
    plugins: [svelte({ configFile: false })],
    build: { write: false, lib: { entry: consumerEntry, name: 'TestConsumer', formats: ['iife'] } },
  })
  const files = [result].flat().flatMap(bundle => bundle.output)
  const entry = files.find(item => item.type === 'chunk' && item.isEntry)
  assert.ok(entry, 'Svelte consumer build must include an entry chunk')
  const page = await testPage(t)
  for (const file of files.filter(file => file.type === 'asset' && file.fileName.endsWith('.css'))) {
    await page.addStyleTag({ content: String(file.source) })
  }
  await page.addScriptTag({ content: entry.code })
  const state = async () => JSON.parse(await page.locator('output').textContent())
  await page.getByRole('radio', { name: 'Week' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.getByLabel('Session note').fill('Ready')
  await page.getByText('Session details', { exact: true }).click()
  await page.waitForFunction(() => JSON.parse(document.querySelector('output').textContent).open)
  assert.deepEqual(await state(), { period: 'month', note: 'Ready', open: true, changes: ['month', 'Ready'] })
  await page.getByRole('button', { name: 'Reset view' }).click()
  assert.ok(await page.getByRole('radio', { name: 'Week' }).isChecked())
  assert.equal(await page.getByLabel('Session note').inputValue(), '')
  assert.deepEqual(await state(), { period: 'week', note: '', open: false, changes: ['month', 'Ready'] })
  assert.equal(await page.evaluate(() => customElements.get('pt-segment-control')), undefined)
})

test('capture coverage distinguishes missing records from an empty plan and honors reduced motion', async t => {
  const page = await browserElements(t, `
    <pt-capture-coverage id="capture" label="Sprint capture"
      items='[{"label":"Warmup","recorded":true},{"label":"Sprint","recorded":false}]'></pt-capture-coverage>
  `)
  const capture = page.locator('#capture')
  const summary = capture.locator('summary')
  assert.match(await summary.innerText(), /1 of 2 recorded/)
  assert.equal(await capture.locator('summary').count(), 1)
  await summary.focus()
  await page.keyboard.press('Space')
  const sprint = capture.getByRole('listitem').filter({ hasText: 'Sprint' })
  assert.match(await sprint.innerText(), /Missing/)
  const warmup = capture.getByRole('listitem').filter({ hasText: 'Warmup' })
  assert.match(await warmup.innerText(), /Recorded/)
  const chevron = summary.locator('[aria-hidden="true"]')
  const motionDuration = () => chevron.evaluate(el => getComputedStyle(el).transitionDuration)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await motionDuration(), '0s')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  assert.ok(parseFloat(await motionDuration()) > 0)
  await capture.evaluate(el => el.style.setProperty('--pt-motion-short', '0ms'))
  assert.equal(await motionDuration(), '0s')
  await page.keyboard.press('Enter')
  await sprint.waitFor({ state: 'hidden' })
  await capture.evaluate(el => { el.items = [{ label: 'Sprint', recorded: false }] })
  assert.match(await summary.innerText(), /0 of 1 recorded/)
  await capture.evaluate(el => { el.items = [] })
  await capture.getByText('No records expected').waitFor()
  assert.equal(await summary.count(), 0)
})

test('replay scrubber distinguishes zero duration, missing duration and a precise end time', async t => {
  const page = await browserElements(t, `
    <pt-replay-scrubber id="replay" label="Review replay" value="0"></pt-replay-scrubber>
  `)
  const replay = page.locator('#replay')
  const slider = replay.getByRole('slider', { name: 'Review replay' })
  await replay.getByText('Duration unavailable').waitFor()
  assert.ok(await slider.isDisabled())
  await replay.evaluate(el => { el.duration = 0 })
  assert.ok(await slider.isDisabled())
  assert.equal(await slider.getAttribute('aria-valuetext'), '0 seconds of 0 seconds')
  await replay.evaluate(el => {
    el.duration = 5.27
    window.seeks = []
    document.addEventListener('pt-change', e => window.seeks.push([e.target.id, e.detail.value]))
  })
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('PageUp')
  await page.keyboard.press('End')
  assert.equal(await slider.inputValue(), '5.27')
  assert.equal(await slider.getAttribute('aria-valuetext'), '5.27 seconds of 5.27 seconds')
  await page.keyboard.press('End')
  await page.keyboard.press('Home')
  assert.equal(await replay.evaluate(el => el.value), 0)
  assert.deepEqual(await page.evaluate(() => window.seeks), [
    ['replay', 0.1], ['replay', 1.1], ['replay', 5.27], ['replay', 0],
  ])
})

test('undo notices announce a change and return focus after either recovery action', async t => {
  const page = await browserElements(t, `
    <button id="trigger">Remove capture</button>
    <pt-undo-notice id="notice" message="Capture removed" action="Restore capture"></pt-undo-notice>
  `)
  const notice = page.locator('#notice')
  const undo = notice.getByRole('button', { name: 'Restore capture' })
  const dismiss = notice.getByRole('button', { name: 'Dismiss' })
  await page.evaluate(() => {
    window.noticeEvents = []
    for (const type of ['pt-undo', 'pt-close']) {
      document.addEventListener(type, e => window.noticeEvents.push([e.target.id, e.type]))
    }
    document.querySelector('#trigger').addEventListener('click', () => { document.querySelector('#notice').open = true })
  })
  await page.locator('#trigger').focus()
  await page.keyboard.press('Enter')
  await undo.waitFor()
  assert.equal(await notice.getByRole('status').innerText(), 'Capture removed')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'trigger')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await undo.waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => document.activeElement.id), 'trigger')
  assert.equal(await notice.evaluate(el => el.open), false)
  await page.keyboard.press('Enter')
  await dismiss.focus()
  await page.keyboard.press('Enter')
  await dismiss.waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => document.activeElement.id), 'trigger')
  assert.deepEqual(await page.evaluate(() => window.noticeEvents), [['notice', 'pt-undo'], ['notice', 'pt-close']])
})

test('preference switches toggle by keyboard and disabled and programmatic changes stay silent', async t => {
  const page = await browserElements(t, `
    <pt-preference-switch id="captions" label="Replay captions"></pt-preference-switch>
    <pt-preference-switch id="audio" label="Replay audio" checked disabled></pt-preference-switch>
  `)
  await page.evaluate(() => {
    window.switchEvents = []
    document.addEventListener('pt-change', e => window.switchEvents.push([e.target.id, e.detail.checked]))
  })
  const captions = page.getByRole('switch', { name: 'Replay captions' })
  const audio = page.getByRole('switch', { name: 'Replay audio' })
  assert.equal(await captions.isChecked(), false)
  assert.ok(await audio.isChecked())
  assert.ok(await audio.isDisabled())
  await captions.focus()
  await page.keyboard.press('Space')
  assert.ok(await captions.isChecked())
  assert.equal(await page.locator('#captions').evaluate(el => el.checked), true)
  await page.keyboard.press('Space')
  assert.equal(await captions.isChecked(), false)
  await audio.evaluate(el => el.click())
  assert.ok(await audio.isChecked())
  await page.locator('#captions').evaluate(el => { el.checked = true })
  assert.ok(await captions.isChecked())
  assert.deepEqual(await page.evaluate(() => window.switchEvents), [['captions', true], ['captions', false]])
})

test('split chart shows timed values immediately and replays the chosen cadence once', async t => {
  const page = await browserElements(t, `
    <pt-split-chart id="splits" label="Sprint splits" items='[
      {"label":"Rep 1","value":2.4},{"label":"Rep 2","value":3.15},{"label":"Rep 3","value":0}
    ]'></pt-split-chart>
  `)
  const chart = page.getByRole('figure', { name: 'Sprint splits' })
  const host = page.locator('#splits')
  assert.deepEqual(await chart.getByRole('term').allTextContents(), ['Rep 1', 'Rep 2', 'Rep 3'])
  const values = await chart.getByRole('definition').allInnerTexts()
  assert.deepEqual(values.map(text => text.trim()), ['2.40 s', '3.15 s', '0.00 s'])
  const bars = chart.locator('.bar')
  assert.equal(await bars.count(), 2, 'a measured zero has zero bar width')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const delays = () => bars.evaluateAll(els => els.map(el => parseFloat(getComputedStyle(el).animationDelay)))
  assert.equal((await delays())[0], 0)
  assert.ok((await delays())[1] > 0)
  await host.evaluate(el => { el.effect = 'together' })
  assert.deepEqual(await delays(), [0, 0])
  const previous = await bars.first().elementHandle()
  await host.evaluate(el => { el.replay = 1 })
  assert.equal(await previous.evaluate(el => el.isConnected), false)
  assert.equal(await bars.first().evaluate(el => getComputedStyle(el).animationIterationCount), '1')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await bars.first().evaluate(el => getComputedStyle(el).animationName), 'none')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await host.evaluate(el => { el.style.setProperty('--pt-motion-short', '0ms'); el.effect = 'stagger' })
  assert.equal(await bars.first().evaluate(el => getComputedStyle(el).animationDuration), '0s')
  assert.deepEqual(await delays(), [0, 0])
  await host.evaluate(el => { el.items = [] })
  await chart.getByText('No split times recorded.').waitFor()
  assert.equal(await chart.getByRole('definition').count(), 0)
})

test('the offline motion board compares metric treatments and preserves the reduced-motion preference', async t => {
  const page = await testPage(t)
  const externalRequests = []
  page.on('request', request => {
    if (/^https?:/.test(request.url())) externalRequests.push(request.url())
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(new URL('../../artifacts/fieldkit/index.html#motion', import.meta.url).href)
  await page.selectOption('#board-tempo', 'slow')
  const metric = page.locator('#motion-metric')
  assert.equal(await metric.locator('.spoken').textContent(), '3.42 s')
  assert.equal(await metric.locator('.outgoing').count(), 0)

  await page.getByRole('button', { name: 'Play change', exact: true }).click()
  await metric.locator('.roll-in').first().waitFor({ state: 'attached' })
  assert.equal(await metric.locator('.spoken').textContent(), '3.38 s')
  const crossfade = page.getByRole('radio', { name: 'Crossfade' })
  await crossfade.focus()
  await page.keyboard.press('Space')
  await metric.locator('.fade-in').waitFor({ state: 'attached' })
  assert.equal(await metric.locator('.spoken').textContent(), '3.38 s')

  const chart = page.locator('#motion-chart')
  await page.getByRole('radio', { name: 'Together' }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Replay', exact: true }).click()
  assert.equal(await chart.evaluate(element => element.replay), 2)
  assert.equal(await chart.evaluate(element => element.effect), 'together')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(() => document.getElementById('board-tempo').disabled)
  assert.equal(await page.locator('#board-tempo').inputValue(), 'off')
  await page.getByRole('button', { name: 'Play change', exact: true }).click()
  assert.equal(await metric.locator('.spoken').textContent(), '3.38 s')
  assert.equal(await metric.locator('.outgoing').count(), 0)
  assert.deepEqual(externalRequests, [])
})

test('the local comparison applies each study and replay to both independent boards', async t => {
  const page = await testPage(t)
  const network = []
  page.on('request', request => {
    if (/^https?:/.test(request.url())) network.push(request.url())
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(new URL('../../artifacts/fieldkit/compare.html', import.meta.url).href)
  const motion = page.frame({ url: /\/index\.html\?embed=1#motion$/ })
  const studio = page.frame({ url: /\/studio\.html\?embed=1#studies$/ })
  assert.ok(motion && studio, 'both dedicated local embed URLs must load')
  const play = page.getByRole('button', { name: 'Replay both' })
  const resultA = motion.locator('#motion-metric')
  const resultB = studio.locator('#studio-metric')
  for (const metric of [resultA, resultB]) {
    await metric.locator('.spoken').filter({ hasText: '3.42 s' }).waitFor({ state: 'attached' })
  }
  await play.click()
  for (const metric of [resultA, resultB]) {
    await metric.locator('.spoken').filter({ hasText: '3.38 s' }).waitFor({ state: 'attached' })
    assert.equal(await metric.locator('.outgoing, .prior').count(), 0)
  }

  await page.getByRole('radio', { name: 'Split chart' }).check()
  const chartA = motion.locator('#motion-chart')
  const chartB = studio.locator('#studio-chart')
  await chartA.getByRole('figure').waitFor()
  await chartB.getByRole('figure').waitFor()
  assert.equal(await resultA.isVisible(), false)
  assert.equal(await resultB.isVisible(), false)
  assert.deepEqual(await chartA.getByRole('term').allTextContents(), await chartB.locator('.station').allTextContents())
  const checkpointTimes = await chartB.locator('.time').allInnerTexts()
  assert.deepEqual(checkpointTimes.map(s => s.trim()), ['1.04 s', '1.92 s', '2.71 s', '3.42 s'])
  await play.click()
  for (const [frame, id] of [[motion, 'motion-chart'], [studio, 'studio-chart']]) {
    await frame.waitForFunction(id => document.getElementById(id).replay > 0, id)
  }
  assert.equal(await chartB.locator('.line').first().evaluate(el => getComputedStyle(el).animationName), 'none')

  await page.getByRole('radio', { name: 'Capture review' }).check()
  const detailsA = motion.locator('pt-capture-coverage details')
  const detailsB = studio.locator('#studio-coverage details')
  await detailsA.waitFor()
  await detailsB.waitFor()
  assert.equal(await detailsA.evaluate(el => el.open), false)
  assert.equal(await detailsB.evaluate(el => el.open), false)
  await detailsB.locator('summary').click()
  assert.equal(await detailsB.evaluate(el => el.open), true)
  await play.click()
  for (const details of [detailsA, detailsB]) await details.locator('li').first().waitFor()
  assert.deepEqual(await detailsA.locator('li').count(), await detailsB.locator('li').count())
  await play.click()
  for (const details of [detailsA, detailsB]) await details.locator('li').first().waitFor({ state: 'hidden' })

  const pace = page.locator('#controls select')
  assert.ok(await pace.isDisabled())
  assert.equal(await pace.inputValue(), 'off')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await pace.selectOption('slow')
  for (const [frame, board] of [[motion, 'motion'], [studio, 'studies']]) {
    await frame.waitForFunction(id => document.getElementById(id).dataset.tempo === 'slow', board)
  }
  await page.getByRole('radio', { name: 'Full boards' }).check()
  await motion.locator('#rep-scrubber').getByRole('slider').waitFor()
  await studio.locator('#studio-photo').getByRole('slider').waitFor()
  assert.equal(await motion.locator('#motion article.study:visible').count(), 6)
  assert.equal(await studio.locator('.studio-study:visible').count(), 4)
  await page.getByRole('radio', { name: 'Sprint result' }).check()
  await motion.locator('#rep-scrubber').waitFor({ state: 'hidden' })
  await studio.locator('#studio-photo').waitFor({ state: 'hidden' })
  assert.equal(await motion.locator('#motion article.study:visible').count(), 1)
  assert.equal(await studio.locator('.studio-study:visible').count(), 1)

  await page.setViewportSize({ width: 1280, height: 800 })
  const positions = () => page.locator('iframe').evaluateAll(els => els.map(el => el.getBoundingClientRect().top))
  const desktop = await positions()
  assert.equal(desktop[0], desktop[1])
  await page.setViewportSize({ width: 320, height: 720 })
  const phone = await positions()
  assert.ok(phone[1] > phone[0])
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(network, [])
})

test('the standalone Track Notes photo comparison supports keyboard endpoints and a single image description', async t => {
  const page = await testPage(t)
  await page.goto(new URL('../../artifacts/fieldkit/studio.html', import.meta.url).href)
  const photo = page.locator('#studio-photo')
  const slider = photo.getByRole('slider')
  await slider.focus()
  await slider.press('End')
  assert.equal(await slider.inputValue(), '100')
  assert.equal(await slider.getAttribute('aria-valuetext'), '100% monochrome')
  await slider.press('ArrowLeft')
  assert.equal(await photo.evaluate(el => el.value), 99)
  await slider.press('Home')
  assert.equal(await slider.getAttribute('aria-valuetext'), '0% monochrome')
  const image = photo.getByRole('img')
  assert.equal(await image.count(), 1)
  assert.ok((await image.getAttribute('alt')).trim())
  assert.ok(await image.evaluate(el => el.complete && el.naturalWidth > 0))
})
