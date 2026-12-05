// Only the Standard text tables have the units used by the picker benchmark.
export const PRICING_URL = 'https://developers.openai.com/api/docs/pricing.md';
export const MODEL_ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

function columns(cells) {
  const headers = cells.map(cell => cell.toLowerCase());
  const short = headers.some(header => header.startsWith('short context '));
  const prefix = short ? 'short context ' : '';
  const indices = ['model', prefix + 'input', prefix + 'output'].map(key => headers.indexOf(key));
  if (indices.includes(-1)) throw new Error('Unrecognized Standard pricing columns');
  return indices;
}

function dollars(cell) {
  if (/^(?:-|—|n\/a)$/i.test(cell)) return null;
  if (/^free$/i.test(cell)) return 0;
  if (!/^\$\d+(?:\.\d+)?$/.test(cell)) throw new Error('Invalid USD token rate');
  const value = Number(cell.slice(1));
  if (!Number.isFinite(value)) throw new Error('Non-finite token rate');
  return value;
}

function readTables(lines, start, rates) {
  const end = lines.findIndex((line, i) => i > start && /^#{1,6}\s/.test(line));
  if (end < 0) throw new Error('Incomplete pricing document');

  let indices;
  let width;
  for (const line of lines.slice(start + 1, end)) {
    if (!line) continue;
    if (!line.startsWith('|')) {
      if (indices) break;
      continue;
    }
    if (!line.endsWith('|')) throw new Error('Incomplete pricing row');
    const cells = line.slice(1, -1).split('|').map(cell => cell.trim());
    if (cells.some(cell => /^model$/i.test(cell))) {
      indices = columns(cells);
      width = cells.length;
      continue;
    }
    if (cells.every(cell => /^:?-{3,}:?$/.test(cell))) continue;
    if (!indices || cells.length !== width) throw new Error('Invalid Standard pricing table');
    const [name, rawInput, rawOutput] = indices.map(index => cells[index]);
    if (/\((?:long context|>[^)]+context length)\)$/i.test(name)) continue;
    const id = name.replace(/\s+\([^)]*\)$/, '').replace(/\s+Deprecated$/i, '').toLowerCase();
    if (!MODEL_ID.test(id)) throw new Error('Unrecognized model ID');
    const input = dollars(rawInput);
    const output = dollars(rawOutput);
    if (input === null || output === null) continue;
    const existing = rates.get(id);
    if (existing && (existing.input !== input || existing.output !== output)) {
      throw new Error('Conflicting Standard rates');
    }
    rates.set(id, { input, output });
  }
  if (!indices) throw new Error('Missing Standard pricing table');
}

export function parsePricing(markdown) {
  const lines = markdown.split(/\r?\n/).map(line => line.trim());
  const start = lines.findIndex(line => /^#{1,6}\s+Standard pricing data$/i.test(line));
  const perMillion = line => /per (?:1M|1 million) tokens\b/i.test(line);
  if (start < 0 || !lines.slice(0, start).some(perMillion)) {
    throw new Error('Standard per-million-token pricing section missing');
  }
  const rates = new Map();
  readTables(lines, start, rates);
  if (!rates.size) throw new Error('No comparable Standard prices');

  const specialized = lines.findIndex(line => /^(?:#{1,6}\s+)?Specialized models$/i.test(line));
  if (specialized !== -1) {
    const table = lines.findIndex((line, i) => i > specialized && /^#{1,6}\s+.*pricing table data$/i.test(line));
    const intro = lines.slice(specialized + 1, table);
    if (table === -1 || !intro.some(perMillion) || intro.filter(Boolean).at(-1) !== 'Standard') {
      throw new Error('Unrecognized specialized pricing section');
    }
    readTables(lines, table, rates);
  }
  return Object.fromEntries(rates);
}

// Each rate is in USD per million tokens. The benchmark uses 1,000 of each.
export function benchmarkCost({ input, output }) {
  return (input + output) / 1000;
}

export function cheapestOption(options) {
  let cheapest = null;
  for (const option of options) {
    if (!option.selectable || !option.rate) continue;
    const cost = benchmarkCost(option.rate);
    if (cost > 0 && (!cheapest || cost < benchmarkCost(cheapest.rate))) cheapest = option;
  }
  return cheapest;
}

const multiplierFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export function multiplier(rate, baseline) {
  const ratio = benchmarkCost(rate) / benchmarkCost(baseline);
  if (ratio > 1 && ratio < 1.005) return '<1.01×';
  return multiplierFormat.format(ratio) + '×';
}
