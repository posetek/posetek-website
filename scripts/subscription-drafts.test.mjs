import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { STATIC_PUBLIC_FILES } from './astro-assets.mjs';

const root = new URL('../', import.meta.url);
for (const [name, other] of [['terms', 'refunds'], ['refunds', 'terms']]) {
  test(`the ${name} review copy opens locally and stays out of releases`, () => {
    const file = new URL(`docs/subscription-drafts/${name}.html`, root);
    const html = readFileSync(file, 'utf8');
    assert.match(html, /Draft for review · Not in effect/);
    assert.match(html, /14-day (?:free )?trial/);
    assert.doesNotMatch(html, /\b(?:7|seven)[ -]days?\b/i);
    if (name === 'terms') {
      assert.match(html, /After 14 days, Stripe charges \$19\.99 USD per month/);
    }
    assert.match(html, /name="robots" content="noindex, nofollow, noarchive"/);
    assert.match(html, /mailto:admin@posetek\.net/);
    assert.ok(html.includes(`href="${other}.html"`));
    assert.doesNotMatch(html, /<(?:form|script|iframe|base)\b/i);
    for (const [, target] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (['https://posetek.net/privacy', 'mailto:admin@posetek.net'].includes(target)) continue;
      const path = new URL(target, file);
      assert.ok(path.href.startsWith(root.href) && existsSync(path), target);
    }
    assert.ok(!STATIC_PUBLIC_FILES.some(path => path.startsWith('/' + name + '/')));
    assert.ok(!existsSync(new URL(`app/astro/public/${name}/index.html`, root)));
    assert.ok(!existsSync(new URL(`app/astro/pages/${name}.astro`, root)));
  });
}
