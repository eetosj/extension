import { benchmarkCost, multiplier } from './pricing.js';

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 8,
});
const checkedDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function describe(option, baseline, snapshot) {
  const date = snapshot?.checkedAt ? checkedDate.format(snapshot.checkedAt) : null;
  const checked = date ? (snapshot.stale ? 'Cached prices checked ' : 'Prices checked ') + date : '';
  if (option.kind === 'varies') {
    return { badge: 'Varies', detail: 'The model can change with automatic routing or the selected reasoning level.' };
  }
  if (!option.rate) {
    let reason = 'No verified API price for this picker option.';
    if (option.id) reason = 'Standard API price unavailable for ' + option.id + '.';
    if (!date) reason = 'OpenAI pricing could not be loaded.';
    return { badge: 'Price unavailable', detail: [reason, checked].filter(Boolean).join('\n') };
  }
  const { input, output } = option.rate;
  const cost = benchmarkCost(option.rate);
  const badge = baseline ? 'API ' + multiplier(option.rate, baseline.rate) : 'API ' + dollars.format(cost);
  return { badge, detail: [
    option.id + ' · Standard API pricing',
    dollars.format(input) + ' input / ' + dollars.format(output) + ' output per 1M tokens',
    '1,000 input + 1,000 output tokens ≈ ' + dollars.format(cost),
    baseline ? '1× baseline: ' + baseline.label + ' (' + baseline.id + ')' : 'No positive selectable baseline.',
    checked,
  ].filter(Boolean).join('\n') };
}
