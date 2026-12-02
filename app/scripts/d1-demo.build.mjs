import { build } from 'vite';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mock } from './d1-referrals.fixture.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const outDir = fileURLToPath(new URL('../../../demo-site/dist/', import.meta.url));
await build({ root, configFile: false, publicDir: false, plugins: [{
  name: 'd1-demo-only', enforce: 'pre',
  resolveId(source) { if (/\/lib\/firebase(?:\.ts)?$/.test(source)) return '\0d1-demo-firebase'; },
  // Simulate a short request so testers can see the table's loading state.
  load(id) { if (id === '\0d1-demo-firebase') return mock.replace('listDelayMillis: 0', 'listDelayMillis: 450').replace("text: record.approval.playerName", "text: 'POSETEK DEMO — FICTIONAL ATHLETE\\n\\n' + record.approval.playerName"); },
  transform(code, id) { if (id.endsWith('/AcademyReferrals.tsx')) return code.replace('Only PoseTek admins can access this workspace.', 'Changes here apply only to your demo session.'); },
  transformIndexHtml: { order: 'pre', handler: () => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>PoseTek Academy Referrals Demo</title></head><body class="pt-pose pt-admin portal-body"><div id="root"></div><script type="module" src="/src/pages/admin/views/D1Demo.tsx"></script></body></html>' },
}], build: { outDir, emptyOutDir: true, sourcemap: false } });
await mkdir(`${outDir}/brand`, { recursive: true });
await copyFile(`${root}/public/brand/posetek-p.svg`, `${outDir}/brand/posetek-p.svg`);
await writeFile(`${outDir}/robots.txt`, 'User-agent: *\nDisallow: /\n');
for (const file of await readdir(`${outDir}/assets`)) {
  const contents = await readFile(`${outDir}/assets/${file}`, 'utf8');
  assert.doesNotMatch(contents, /firebaseio\.com|googleapis\.com|firebaseapp\.com|AIza[\w-]{30,}/, 'Demo must not contain live Firebase endpoints or credentials');
}
