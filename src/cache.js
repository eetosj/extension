import { MODEL_ID, parsePricing, PRICING_URL } from './pricing.js';

export const DAY = 24 * 60 * 60 * 1000;
export const RETRY = 5 * 60 * 1000;
export const PRICE_REQUEST = 'model-prices/get-standard-rates';
const CACHE = 'standardPricesV1';
const RETRY_AT = 'pricingRetryAt';

function validSnapshot(snapshot, now) {
  if (!snapshot || !Number.isFinite(snapshot.checkedAt) || snapshot.checkedAt <= 0 ||
      snapshot.checkedAt > now || !snapshot.rates || typeof snapshot.rates !== 'object') return false;
  const entries = Object.entries(snapshot.rates);
  return entries.length > 0 && entries.every(([id, rate]) =>
    MODEL_ID.test(id) && rate && [rate.input, rate.output].every(n => Number.isFinite(n) && n >= 0));
}

export function createPriceService(storage, fetchImpl = fetch, clock = Date.now) {
  let pending;
  async function load() {
    const now = clock();
    const stored = await storage.get([CACHE, RETRY_AT]);
    const saved = validSnapshot(stored[CACHE], now) ? stored[CACHE] : null;
    if (saved && now < saved.checkedAt + DAY) {
      return { ...saved, refreshAt: saved.checkedAt + DAY, stale: false };
    }
    const fallback = saved ?? { rates: {}, checkedAt: null };
    if (stored[RETRY_AT] > now && stored[RETRY_AT] <= now + RETRY) {
      return { ...fallback, refreshAt: stored[RETRY_AT], stale: Boolean(saved) };
    }
    let rates;
    try {
      const response = await fetchImpl(PRICING_URL, {
        credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
        cache: 'no-store', signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('Pricing document unavailable');
      rates = parsePricing(await response.text());
    } catch {
      const refreshAt = clock() + RETRY;
      await storage.set({ [RETRY_AT]: refreshAt });
      return { ...fallback, refreshAt, stale: Boolean(saved) };
    }
    const snapshot = { rates, checkedAt: clock() };
    await storage.set({ [CACHE]: snapshot, [RETRY_AT]: 0 });
    return { ...snapshot, refreshAt: snapshot.checkedAt + DAY, stale: false };
  }
  // Two tabs may open pickers while the same background process is fetching.
  return () => (pending ??= load().finally(() => { pending = undefined; }));
}
