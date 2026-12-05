import { PRICE_REQUEST, RETRY } from './cache.js';
import { resolveList } from './models.js';
import { cheapestOption } from './pricing.js';
import { describe } from './presentation.js';
import { badgeSelector, menuSelector, openerFromEvent, outsidePicker, pickerBounds, placeBadge, readPickers } from './picker.js';

const extension = globalThis.browser ?? chrome;
const tipAttribute = 'data-chatgpt-api-price-tip';
const ownSelector = badgeSelector + ',[' + tipAttribute + ']';
const rows = new Map();
const owners = new WeakMap();
const activeMenus = new Set();
const tipPrefix = 'chatgpt-api-price-' + crypto.randomUUID() + '-';
let serial = 0;
let lastOpener, snapshot, fetching, timer, frame, hovered, shownTip;

function descriptionIds(row) {
  return (row.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
}

function decorate(row, { badge: text, detail }) {
  let state = rows.get(row);
  if (!state) {
    const badge = document.createElement('span');
    badge.setAttribute('aria-hidden', 'true');
    const tip = document.createElement('span');
    tip.setAttribute(tipAttribute, '');
    tip.setAttribute('role', 'tooltip');
    tip.id = tipPrefix + ++serial;
    tip.hidden = true;
    state = { badge, tip };
    rows.set(row, state);
  }
  const { badge, tip } = state;
  if (badge.textContent !== text) badge.textContent = text;
  const description = text + '\n' + detail;
  if (tip.textContent !== description) tip.textContent = description;
  placeBadge(row, badge);
  const layer = row.closest('dialog[open],:popover-open') ?? document.body;
  if (tip.parentNode !== layer) layer.append(tip);
  const ids = descriptionIds(row);
  if (!ids.includes(tip.id)) row.setAttribute('aria-describedby', [...ids, tip.id].join(' '));
}

function removeDecoration(row, { badge, tip }) {
  const ids = descriptionIds(row).filter(id => id !== tip.id);
  if (ids.length) row.setAttribute('aria-describedby', ids.join(' '));
  else row.removeAttribute('aria-describedby');
  badge.remove();
  tip.remove();
  rows.delete(row);
  if (hovered === row) hovered = null;
}

function decoratedAncestor(target) {
  for (let node = target; node instanceof Element; node = node.parentElement) {
    if (rows.has(node)) return node;
  }
  return null;
}

function showDetails() {
  const focus = document.activeElement;
  const activeId = focus?.getAttribute('aria-activedescendant');
  const row = hovered || decoratedAncestor(activeId && document.getElementById(activeId)) || decoratedAncestor(focus);
  const tip = rows.get(row)?.tip;
  if (shownTip && shownTip !== tip) shownTip.hidden = true;
  shownTip = tip;
  if (!tip) return;
  tip.hidden = false;
  const anchor = row.getBoundingClientRect();
  const menu = pickerBounds(row);
  const box = tip.getBoundingClientRect();
  const gap = 8;
  let left = menu.right + gap;
  let top = anchor.top;
  if (left + box.width > innerWidth - gap) {
    left = menu.left - gap - box.width;
    if (left < gap) {
      left = anchor.left;
      top = menu.bottom + gap;
      if (top + box.height > innerHeight - gap) top = menu.top - box.height - gap;
    }
  }
  tip.style.left = Math.max(gap, Math.min(left, innerWidth - box.width - gap)) + 'px';
  tip.style.top = Math.max(gap, Math.min(top, innerHeight - box.height - gap)) + 'px';
}

async function loadPrices() {
  fetching = true;
  try {
    const result = await extension.runtime.sendMessage(PRICE_REQUEST);
    if (!result?.rates || !Number.isFinite(result.refreshAt)) throw new Error('No price response');
    snapshot = result;
  } catch {
    snapshot = { rates: {}, checkedAt: null, ...snapshot, stale: true, refreshAt: Date.now() + RETRY };
  } finally {
    fetching = false;
    schedule();
  }
}

function render() {
  frame = 0;
  clearTimeout(timer);
  const lists = readPickers(lastOpener, owners, activeMenus);
  const seen = new Set();
  if (lists.length && !document.hidden && !fetching) {
    if (!snapshot || snapshot.refreshAt <= Date.now()) void loadPrices();
    else timer = setTimeout(schedule, snapshot.refreshAt - Date.now());
  }
  for (const list of lists) {
    const options = resolveList(list, snapshot?.rates ?? {});
    const baseline = cheapestOption(options);
    for (const option of options) {
      seen.add(option.row);
      const description = !snapshot && option.kind !== 'varies'
        ? { badge: 'Checking…', detail: 'Reading OpenAI’s Standard API prices.' }
        : describe(option, baseline, snapshot);
      decorate(option.row, description);
    }
  }
  for (const [row, state] of rows) {
    if (!seen.has(row)) removeDecoration(row, state);
  }
  showDetails();
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(render);
}

function containsMenu(node) {
  return node instanceof Element && !node.matches(ownSelector + ',' + outsidePicker) &&
    (node.matches(menuSelector) || Boolean(node.querySelector(menuSelector)) ||
     [...activeMenus].some(menu => node.contains(menu)) || controlledPanel(node));
}

function controlledPanel(node) {
  const controls = lastOpener?.getAttribute('aria-controls');
  return controls && controls.split(/\s+/).some(id => id && (id === node.id || node.querySelector('#' + CSS.escape(id))));
}

// Ignore conversation updates and the extension's own writes. Only menus and
// their ancestors can make work for the renderer.
const observer = new MutationObserver(records => {
  for (const record of records) {
    const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
    if (!target || target.closest(outsidePicker + ',' + ownSelector)) continue;
    if ((rows.size && record.attributeName === 'aria-activedescendant') ||
        target.closest(menuSelector) || [...activeMenus].some(menu => menu.contains(target)) ||
        (record.type === 'attributes' && containsMenu(target)) ||
        [...record.addedNodes, ...record.removedNodes].some(containsMenu)) {
      schedule();
      break;
    }
  }
});
observer.observe(document.documentElement, {
  childList: true, characterData: true, subtree: true, attributes: true,
  attributeFilter: ['aria-expanded', 'aria-hidden', 'aria-disabled', 'aria-selected', 'aria-checked',
    'aria-activedescendant', 'data-state', 'data-disabled', 'data-model-id', 'data-model-slug',
    'data-model-family', 'aria-label', 'hidden', 'disabled', 'inert', 'class', 'style', 'open'],
});

function rememberOpener(event) {
  if (event.type === 'keydown') {
    hovered = null;
    if (rows.size) showDetails();
    if (!['Enter', ' ', 'ArrowDown', 'ArrowRight'].includes(event.key)) return;
  }
  const opener = openerFromEvent(event.target);
  if (opener || ![...activeMenus].some(menu => menu.contains(event.target))) lastOpener = opener;
  if (lastOpener || rows.size) schedule();
}
for (const type of ['pointerdown', 'click', 'keydown']) document.addEventListener(type, rememberOpener, true);
for (const type of ['animationend', 'transitionend']) {
  document.addEventListener(type, event => {
    if (event.target instanceof Element && event.target.closest(menuSelector)) schedule();
  }, true);
}
document.addEventListener('pointerover', event => {
  if (event.target instanceof Element && event.target.closest('[aria-haspopup="menu"]')) {
    const opener = openerFromEvent(event.target);
    if (opener) lastOpener = opener;
  }
  hovered = decoratedAncestor(event.target);
  if (rows.size) showDetails();
}, true);
document.addEventListener('pointerout', event => {
  hovered = decoratedAncestor(event.relatedTarget);
  if (rows.size) showDetails();
}, true);
document.addEventListener('focusin', showDetails, true);
document.addEventListener('focusout', () => queueMicrotask(showDetails), true);
window.addEventListener('resize', schedule);
document.addEventListener('scroll', () => { if (shownTip) showDetails(); }, { capture: true, passive: true });
document.addEventListener('visibilitychange', schedule);
window.addEventListener('pageshow', schedule);
schedule();
