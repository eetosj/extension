import { createPriceService, PRICE_REQUEST, RETRY } from './cache.js';

const extension = globalThis.browser ?? chrome;
const getPrices = createPriceService(extension.storage.local);

extension.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message !== PRICE_REQUEST) return false;
  getPrices().then(reply, () => {
    reply({ rates: {}, checkedAt: null, refreshAt: Date.now() + RETRY, stale: false });
  });
  return true;
});
