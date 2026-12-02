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
