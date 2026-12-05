import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createPriceService, DAY, RETRY } from '../src/cache.js';
import { PRICING_URL } from '../src/pricing.js';

const markdown = await readFile(new URL('./fixtures/pricing.md', import.meta.url), 'utf8');
function harness() {
  const state = { now: Date.UTC(2026, 11, 5), stored: {}, calls: 0, response: markdown };
  const storage = {
    async get() { return structuredClone(state.stored); },
    async set(values) { Object.assign(state.stored, structuredClone(values)); },
  };
  const request = async (url, init) => {
    assert.equal(url, PRICING_URL);
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    state.calls++;
    if (state.response instanceof Error) throw state.response;
    return new Response(state.response, { status: state.status ?? 200 });
  };
  state.start = () => createPriceService(storage, request, () => state.now);
  return state;
}

test('concurrent pickers and restarted background processes share a daily cache', async () => {
  const h = harness();
  const get = h.start();
  const [a, b] = await Promise.all([get(), get()]);
  assert.deepEqual(a, b);
  assert.equal(a.checkedAt, h.now);
  h.now += DAY - 1;
  assert.equal((await h.start()()).checkedAt, a.checkedAt);
  assert.equal(h.calls, 1);
  h.now++;
  const fresh = await get();
  assert.equal(h.calls, 2);
  assert.equal(fresh.checkedAt, h.now);
});

test('offline first use is unavailable and automatically retries after backoff', async () => {
  const h = harness();
  h.response = new Error('offline');
  const missing = await h.start()();
  assert.deepEqual(missing.rates, {});
  assert.equal(missing.checkedAt, null);
  h.response = markdown;
  assert.deepEqual(await h.start()(), missing);
  assert.equal(h.calls, 1);
  h.now += RETRY;
  assert.ok((await h.start()()).rates['gpt-6-sol']);
});

test('bad Markdown and HTTP errors preserve both the last prices and verification date', async () => {
  const h = harness();
  const saved = await h.start()();
  h.now += DAY;
  for (const status of [200, 503]) {
    h.response = 'unrecognized page';
    h.status = status;
    const result = await h.start()();
    assert.deepEqual(result.rates, saved.rates);
    assert.equal(result.checkedAt, saved.checkedAt);
    assert.equal(result.stale, true);
    h.now += RETRY;
  }
  h.status = 200;
  h.response = markdown.replace('$50.00', '$45.00');
  const recovered = await h.start()();
  assert.equal(recovered.rates['gpt-6-astra'].output, 45);
  assert.equal(recovered.stale, false);
  assert.equal(recovered.checkedAt, h.now);
});

test('does not trust malformed storage as a verified cache', async () => {
  const h = harness();
  h.stored.standardPricesV1 = { checkedAt: h.now, rates: { model: { output: -12, input: 2 } } };
  h.response = new Error('offline');
  assert.equal((await h.start()()).checkedAt, null);
});
