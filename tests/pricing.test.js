import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parsePricing, benchmarkCost, cheapestOption, multiplier } from '../src/pricing.js';
import { resolveList, resolveOption } from '../src/models.js';
import { describe } from '../src/presentation.js';

const markdown = await readFile(new URL('./fixtures/pricing.md', import.meta.url), 'utf8');
const rates = parsePricing(markdown);
const snapshot = { rates, checkedAt: Date.UTC(2026, 11, 5), stale: false };
function option(label, extra = {}) {
  const row = { label, selectable: true, ...extra };
  return { ...row, ...resolveOption(row, rates) };
}

test('parses Standard text rates by column name across both header shapes', () => {
  assert.deepEqual(rates['gpt-6-sol'], { input: 2, output: 10 });
  assert.deepEqual(rates['gpt-4o-mini'], { input: 0.15, output: 0.60 });
  assert.deepEqual(rates['gpt-5.4'], { input: 2.50, output: 15 });
  assert.ok(!Object.hasOwn(rates, 'gpt-batch-only'));
  assert.ok(!Object.hasOwn(rates, 'gpt-missing-output'));
});

test('rejects missing units, damaged or conflicting rows, truncated or changed tables', () => {
  for (const bad of [
    '<html>Service unavailable</html>', markdown.replace('1M tokens', '1K tokens'),
    markdown.replace('Short context input', 'Short context write'), markdown.replace('$2.00', 'USD 2.00'),
    markdown.replace('gpt-6-astra', 'gpt-6-sol'), markdown.split('### Batch')[0],
    markdown.replace('| o3 | $8.00 | $0.50 | $2.00 |', '| o3 | $8.00 |'),
  ]) assert.throws(() => parsePricing(bad));
});

test('reads short-context specialized text rows and excludes alternate tiers and missing outputs', () => {
  const expanded = markdown + [
    '', 'Specialized models', 'Prices per 1M tokens.', 'Standard', '### Grouped Pricing Table data',
    '| Category | Model | Input | Output |', '| --- | --- | --- | --- |',
    '| Chat | test-model (short context) | $2.00 | $6.00 |',
    '| Chat | test-model (long context) | $4.00 | $12.00 |',
    '| Moderation | moderation | Free | - |', 'Fast', '### Grouped Pricing Table data',
    '| Category | Model | Input | Output |', '| --- | --- | --- | --- |',
    '| Chat | test-model (short context) | $10.00 | $30.00 |',
  ].join('\n');
  const result = parsePricing(expanded);
  assert.deepEqual(result['test-model'], { input: 2, output: 6 });
  assert.ok(!Object.hasOwn(result, 'moderation'));
});

test('documented Pro mapping and a 1k + 1k benchmark give 1× and 5×', () => {
  const sol = option('GPT‑6 Sol');
  const pro = option('Pro', { family: 'GPT-6' });
  assert.equal(pro.id, 'gpt-6-astra');
  assert.equal(benchmarkCost(sol.rate), 0.012);
  assert.equal(benchmarkCost(pro.rate), 0.060);
  const base = cheapestOption([pro, sol]);
  assert.equal(describe(sol, base, snapshot).badge, 'API 1×');
  assert.equal(describe(pro, base, snapshot).badge, 'API 5×');
  assert.match(describe(pro, base, { ...snapshot, stale: true }).detail, /Cached prices checked/);
});

test('ties, singletons, newly inserted cheap models and excluded rows', () => {
  const first = option('GPT-6 Sol');
  const tied = option('GPT-6.2 Sol');
  const cheap = option('GPT-4o mini');
  const list = [option('Auto'), option('Unknown'), { ...cheap, selectable: false }, first, tied];
  assert.equal(cheapestOption([first]), first);
  assert.equal(cheapestOption(list), first);
  assert.equal(multiplier(tied.rate, first.rate), '1×');
  assert.equal(cheapestOption([...list, cheap]), cheap);
  assert.equal(multiplier(first.rate, cheap.rate), '16×');
  assert.equal(cheapestOption([option('Auto'), { selectable: true, rate: { input: 0, output: 0 } }]), null);
});

test('resolves exact IDs and qualified effort labels without guessing missing or routed prices', () => {
  assert.equal(option('Localized name', { id: 'gpt-6-sol' }).id, 'gpt-6-sol');
  assert.equal(option('6 Pro').id, 'gpt-6-astra');
  assert.equal(option('High', { family: 'GPT-6.2' }).id, 'gpt-6.2-sol');
  assert.equal(option('Pro').kind, 'unknown');
  assert.equal(option('Pro', { family: 'GPT-6.2' }).kind, 'unknown');
  assert.equal(option('GPT-6 Sol Prototype').kind, 'unknown');
  assert.equal(option('Auto', { id: 'gpt-6-sol' }).kind, 'varies');
  assert.equal(option('Instant', { family: 'GPT-6', automatic: true }).kind, 'varies');
  assert.equal(describe(option('unknown'), null, snapshot).badge, 'Price unavailable');
});

test('Latest needs the documented version in the same list and yields to a new rollout', () => {
  const rows = ['Latest', 'GPT-6.2', 'GPT-6'].map(label => ({ label, selectable: true }));
  assert.equal(resolveList(rows, rates)[0].id, 'gpt-6.2-sol');
  assert.equal(resolveList(rows.slice(0, 1), rates)[0].kind, 'unknown');
  assert.equal(resolveList([...rows, { label: 'GPT-7', selectable: true }], rates)[0].kind, 'unknown');
});
