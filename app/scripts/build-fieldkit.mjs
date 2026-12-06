import { access, cp } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { build } from 'vite'

const app = fileURLToPath(new URL('../', import.meta.url))
const output = resolve(app, '../artifacts/fieldkit')
const entry = join(app, 'fieldkit/browser-entry.js')

// HTML attributes arrive as strings. Only components that need a different
// conversion or reflection specify it here. Direct Svelte imports stay native.
const elements = {
  ActionButton: {
    tag: 'pt-action-button',
    props: "disabled: { type: 'Boolean' }, busy: { type: 'Boolean' }",
  },
  AnimatedMetric: { tag: 'pt-animated-metric', props: "replay: { type: 'Number' }" },
  SplitChart: { tag: 'pt-split-chart', props: "items: { type: 'Array' }, replay: { type: 'Number' }" },
  PrintResult: { tag: 'pt-print-result', props: "replay: { type: 'Number' }" },
  CheckpointTrace: { tag: 'pt-checkpoint-trace', props: "items: { type: 'Array' }, replay: { type: 'Number' }" },
  CaptureSheet: { tag: 'pt-capture-sheet', props: "items: { type: 'Array' }, open: { type: 'Boolean', reflect: true }" },
  PhotoCompare: { tag: 'pt-photo-compare', props: "value: { type: 'Number' }" },
  CaptureCoverage: { tag: 'pt-capture-coverage', props: "items: { type: 'Array' }" },
  PreferenceSwitch: {
    tag: 'pt-preference-switch',
    props: "checked: { type: 'Boolean', reflect: true }, disabled: { type: 'Boolean' }",
  },
  ReplayScrubber: {
    tag: 'pt-replay-scrubber',
    props: "duration: { type: 'Number' }, value: { type: 'Number' }",
  },
  UndoNotice: { tag: 'pt-undo-notice', props: "open: { type: 'Boolean', reflect: true }" },
  Disclosure: { tag: 'pt-disclosure', props: "open: { type: 'Boolean', reflect: true }" },
  MetricReadout: { tag: 'pt-metric-readout' },
  ProgressMeter: {
    tag: 'pt-progress-meter',
    props: "value: { type: 'Number' }, max: { type: 'Number' }",
  },
  SegmentControl: { tag: 'pt-segment-control', props: "options: { type: 'Array' }" },
  StatusTag: { tag: 'pt-status-tag' },
  TextField: { tag: 'pt-text-field' },
}

const copies = [
  ['fieldkit/index.html', 'index.html'],
  ['fieldkit/catalog.css', 'catalog.css'],
  ['fieldkit/catalog.js', 'catalog.js'],
  ['fieldkit/motion-board.js', 'motion-board.js'],
  ['fieldkit/studio.html', 'studio.html'],
  ['fieldkit/studio.css', 'studio.css'],
  ['src/styles/track-notes.css', 'track-notes.css'],
  ['fieldkit/studio.js', 'studio.js'],
  ['fieldkit/board-embed.js', 'board-embed.js'],
  ['fieldkit/embed.css', 'embed.css'],
  ['fieldkit/compare.html', 'compare.html'],
  ['fieldkit/compare.css', 'compare.css'],
  ['fieldkit/compare.js', 'compare.js'],
  ['fieldkit/assets', 'assets'],
  ['../docs/features/FIELD_KIT.md', 'FIELD_KIT.md'],
  ['../docs/features/FIELD_KIT_RESEARCH.md', 'FIELD_KIT_RESEARCH.md'],
  ['src/lib/fieldkit/tokens.css', 'tokens.css'],
  ['public/brand/posetek-p.svg', 'assets/posetek-p.svg'],
]
await Promise.all(copies.map(([source]) => access(join(app, source))))

await build({
  root: app,
  configFile: false,
  publicDir: false,
  plugins: [
    {
      name: 'fieldkit-browser-entry',
      resolveId(id) {
        if (id === entry) return '\0' + entry
      },
      load(id) {
        if (id !== '\0' + entry) return
        const registration = Object.entries(elements).map(([component, { tag }]) =>
          `if (!customElements.get('${tag}')) customElements.define('${tag}', kit.${component}.element);`,
        )
        return ["import * as kit from '/src/lib/fieldkit/index.ts';", ...registration].join('\n')
      },
    },
    svelte({
      configFile: false,
      compilerOptions: { customElement: true },
      preprocess: {
        markup({ content, filename }) {
          const props = elements[basename(filename, '.svelte')]?.props
          if (!props) return
          return { code: `<svelte:options customElement={{ props: { ${props} } }} />\n${content}` }
        },
      },
    }),
  ],
  build: {
    outDir: output,
    emptyOutDir: true,
    license: { fileName: 'BUNDLE-LICENSES.md' },
    lib: { entry, name: 'PoseTekFieldkit', formats: ['iife'], fileName: () => 'fieldkit.js' },
  },
})

for (const [source, destination] of copies) {
  await cp(join(app, source), join(output, destination), { recursive: true })
}
console.log(`Field Kit catalog: ${join(output, 'index.html')}`)
