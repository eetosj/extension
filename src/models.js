// Each group uses aliases documented for Chat, independently of the current USD rates.
const aliases = new Map();
function register(source, id, names, chatOnly = false) {
  for (const name of names) aliases.set(name, { id, source, chatOnly });
}
const chatGuide = 'https://help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt';
const chatRateCard = 'https://help.openai.com/en/articles/11481834-chatgpt-rate-card-business-enterpriseedu-credit-based-pricing';
register(chatGuide, 'gpt-6-astra', ['gpt-6-pro', '6-pro']);
register(chatGuide, 'gpt-6-sol', ['gpt-6', 'gpt-6-instant', 'gpt-6-thinking'], true);
register(chatRateCard, 'gpt-6.2-sol', ['gpt-6.2', 'gpt-6.2-thinking'], true);
register('https://developers.openai.com/api/docs/models/gpt-5.6-sol', 'gpt-5.6-sol', ['gpt-5.6']);
register('https://openai.com/index/introducing-gpt-5-5/', 'gpt-5.5', ['gpt-5.5-thinking']);
register('https://openai.com/index/introducing-gpt-5-4/', 'gpt-5.4', ['gpt-5.4-thinking']);

export function modelKey(value = '') {
  return value.normalize('NFKC').toLowerCase().trim().replace(/[‐‑‒–—−]/g, '-')
    .replace(/\s*[›▾⌄]\s*$/, '').replace(/\s+/g, '-')
    .replace(/^(\d+(?:\.\d+)?-(?:astra|sol|terra|luna))$/, 'gpt-$1');
}

const effortKeys = new Set(['instant', 'thinking', 'medium', 'high', 'extra-high']);
const autoKeys = new Set(['auto', 'automatic', 'auto-select', 'automaattinen']);
const defaultKeys = new Set(['default', 'oletus']);

export function looksLikeModel(value) {
  const key = modelKey(value);
  return /^(?:gpt[-\s]?\d|chatgpt-\d|o\d+(?:$|-))/.test(key) ||
    aliases.has(key) || effortKeys.has(key) || autoKeys.has(key) || defaultKeys.has(key) ||
    ['latest', 'pro', 'pro-standard', 'pro-extended', 'think'].includes(key);
}

// Only a model family identified by the picker itself can qualify a bare effort.
export function documentedFamily(label) {
  const key = modelKey(label);
  return /^(?:gpt-6(?:\.2)?(?:-sol)?|gpt-5\.6(?:-sol)?)$/.test(key)
    ? key.replace(/-sol$/, '') : null;
}

export function resolveOption({ id = '', label, family, automatic = false, workList = false }, rates) {
  const keys = [modelKey(id), modelKey(label)].filter(Boolean);
  if (automatic || keys.some(key => autoKeys.has(key))) return { kind: 'varies' };
  if (workList && keys.some(key => defaultKeys.has(key))) return { kind: 'varies' };
  for (const key of keys) {
    if (Object.hasOwn(rates, key)) return { kind: 'model', id: key, rate: rates[key] };
    const alias = aliases.get(key);
    if (alias && !(workList && alias.chatOnly)) return { kind: 'model', id: alias.id, rate: rates[alias.id] };
  }
  // Family + effort combinations are documented in chatGuide and chatRateCard above.
  const key = modelKey(label);
  if (workList) return { kind: 'unknown' };
  const group = documentedFamily(family ?? '');
  let model;
  if (group === 'gpt-6' && ['pro', 'pro-standard', 'pro-extended'].includes(key)) {
    model = 'gpt-6-astra';
  } else if (group && (effortKeys.has(key) || (key === 'latest' && group === 'gpt-6.2'))) {
    model = group + '-sol';
  }
  return model ? { kind: 'model', id: model, rate: rates[model] } : { kind: 'unknown' };
}

export function resolveList(options, rates) {
  // chatGuide documents Latest as GPT-6.2 when that version is offered. A
  // subsequent family rollout needs fresh evidence before inheriting this rule.
  const keys = options.filter(row => row.selectable).map(row => modelKey(row.label));
  // These explicit choices identify Work. Default uses the slider to choose a
  // model. Standard Chat and Work have different meanings for family labels.
  // https://help.openai.com/en/articles/20001275-chatgpt-work-and-codex
  const workList = options.some(row => [modelKey(row.id ?? ''), modelKey(row.label)]
    .some(key => /^(?:gpt-6(?:\.\d+)?-astra|gpt-6\.1-terra|gpt-6-luna)$/.test(key)));
  const hasSixTwo = keys.some(key => documentedFamily(key) === 'gpt-6.2');
  const newerFamily = keys.some(key => {
    const version = /^gpt-(\d+)(?:\.(\d+))?(?:-|$)/.exec(key);
    return version && (+version[1] > 6 || (+version[1] === 6 && +version[2] > 2));
  });
  return options.map(row => {
    const family = modelKey(row.label) === 'latest' && hasSixTwo && !newerFamily ? 'gpt-6.2' : row.family;
    return { ...row, ...resolveOption({ ...row, family, workList }, rates) };
  });
}
