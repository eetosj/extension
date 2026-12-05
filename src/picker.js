import { documentedFamily, looksLikeModel, modelKey } from './models.js';

// Keep site-specific markup here. ChatGPT has both header and composer pickers,
// and submenus can be rendered in portals outside the opening control.
const namedMenu = [
  '[data-model-picker-view]', '[data-model-picker-list]',
  '[data-testid="model-picker"]', '[data-testid="model-picker-menu"]',
  '[data-testid="model-switcher-menu"]', '[data-testid="model-selector-menu"]',
  '[data-testid="thinking-level-menu"]',
].join(',');
export const menuSelector = [namedMenu, '[role="menu"]', '[role="listbox"]', '[role="dialog"]',
  '[data-radix-menu-content]', '[data-radix-popper-content-wrapper]', '[popover]'].join(',');
const namedTrigger = [
  '[data-composer-model-picker] button[aria-haspopup]', '[data-composer-model-picker] [aria-expanded]',
  '[data-testid="model-switcher-dropdown-button"]', '[data-testid="model-selector"]',
  '[data-testid="model-picker-button"]', '[data-testid="thinking-level-button"]',
].join(',');
const markedOption = [
  '[data-model-id]', '[data-model-slug]', '[data-testid^="model-switcher-"]:not([data-testid="model-switcher-dropdown-button"]):not([data-testid="model-switcher-menu"])',
  '[data-testid^="model-option-"]',
].join(',');
const rowSelector = [markedOption, 'button', '[role="button"]', '[role="option"]',
  '[role="menuitem"]', '[role="menuitemradio"]', '[role="radio"]'].join(',');
const titleSelector = '[data-model-name],[data-slot="item-title"],[data-slot="menu-item-label"],[data-model-selection-label]:not([data-model-selection-label=""])';
const headingSelector = '[role="heading"],h1,h2,h3,h4,[data-slot="menu-label"],[data-radix-menu-label]';
const controlSelector = 'button,[role="button"],[aria-haspopup],[aria-expanded]';
export const outsidePicker = '[data-message-author-role],[data-testid^="conversation-turn-"],[contenteditable="true"]';
export const badgeAttribute = 'data-chatgpt-api-price';
export const badgeSelector = '[' + badgeAttribute + ']';

function visible(element) {
  if (element.closest('[hidden],[inert],[aria-hidden="true"],[role="menu"][data-state="closed"],[role="listbox"][data-state="closed"]')) return false;
  return element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    element.getClientRects().length > 0;
}

function labelOf(element) {
  const title = element.querySelector(titleSelector) ?? element;
  let text = (title.getAttribute('data-model-name') || title.innerText || '').trim();
  const badge = element.querySelector(badgeSelector);
  if (badge?.textContent) text = text.replace(badge.textContent, '').trim();
  return text.split(/\r?\n/).map(line => line.trim()).find(Boolean) ||
    element.getAttribute('aria-label')?.trim() || '';
}

// Menu.Item is a column. Its native content line contains a growable label
// followed by any checkmark or shortcut. Leave that trailing slot in place.
export function placeBadge(row, badge) {
  const content = row.querySelector('[data-menu-row-content]');
  let host = row;
  let before = null;
  let layout = 'inline';
  if (row.hasAttribute('data-model-picker-view-toggle')) {
    host = row.querySelector(titleSelector) ?? content ?? row;
  } else if (content) {
    host = content;
    const title = Array.from(content.children).find(node => node.classList.contains('flex-1')) ??
      Array.from(content.children).find(node => node !== badge && node.textContent.trim());
    before = title?.nextElementSibling ?? null;
    if (before === badge) before = badge.nextElementSibling;
    layout = 'column';
  } else {
    host = row.querySelector(titleSelector) ?? row;
  }
  if (badge.getAttribute(badgeAttribute) !== layout) badge.setAttribute(badgeAttribute, layout);
  if (badge.parentElement !== host || badge.nextElementSibling !== before) host.insertBefore(badge, before);
}

export function pickerBounds(row) {
  const surface = row.closest('[data-model-picker-view]') ?? row.closest(menuSelector) ?? row;
  return surface.getBoundingClientRect();
}

function pickerName(text) {
  return /^(?:(?:choose|select|switch|change) (?:a |the )?(?:ChatGPT )?model\b|model(?:s| (?:picker|selector|menu))?$|thinking (?:level|effort)|valitse (?:ChatGPT-)?malli|valitse päättelypanostus|mallit$)/i.test(text);
}

function recognizedTrigger(element) {
  if (!element || element.closest(outsidePicker)) return false;
  if (element.matches(namedTrigger + ',[data-model-picker-view-toggle]')) return true;
  if (element.matches('[aria-haspopup="menu"]') && element.closest('[data-model-picker-list]')) return true;
  const aria = element.getAttribute('aria-label') ?? '';
  if (pickerName(aria) || /model selector|select model|mallin valinta/i.test(aria)) return true;
  if (!element.matches('[aria-haspopup],[aria-expanded]') &&
      !element.closest('header,form,[data-testid*="composer"]')) return false;
  const label = labelOf(element);
  return looksLikeModel(label) || /^(?:(?:more|other|older|legacy) models|vanhemmat mallit|chatgpt)$/i.test(label);
}

export function openerFromEvent(target) {
  const control = target instanceof Element ? target.closest(controlSelector) : null;
  return recognizedTrigger(control) ? control : null;
}

function labelledBy(element) {
  return (element.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
    .map(id => document.getElementById(id)).filter(node => node && !node.closest(outsidePicker));
}

function belongsTo(trigger, menu) {
  if (!trigger?.isConnected || trigger.getAttribute('aria-expanded') === 'false') return false;
  const controls = trigger.getAttribute('aria-controls');
  return !controls || controls.split(/\s+/).includes(menu.id);
}

function findOwner(menu, lastOpener) {
  if (menu.id) {
    const owner = document.querySelector('[aria-controls~="' + CSS.escape(menu.id) + '"]');
    if (owner) return recognizedTrigger(owner) ? owner : null;
  }
  const controls = labelledBy(menu).filter(el => el.matches(controlSelector));
  if (controls.length) return controls.find(recognizedTrigger);
  const label = menu.getAttribute('aria-label');
  if (label && !pickerName(label) && !looksLikeModel(label)) return null;
  if (belongsTo(lastOpener, menu)) return lastOpener;
  return Array.from(document.querySelectorAll(namedTrigger))
    .find(el => el.getAttribute('aria-expanded') === 'true' && belongsTo(el, menu));
}

function familyOf(container) {
  if (!container) return null;
  const own = [container.getAttribute('data-model-family'), container.getAttribute('aria-label')];
  const headings = Array.from(container.querySelectorAll(headingSelector + ',[role="tab"][aria-selected="true"]'))
    .filter(node => node.closest(menuSelector) === container.closest(menuSelector) && visible(node));
  const names = [...own, ...headings.map(labelOf), ...labelledBy(container).map(labelOf)];
  const families = new Set(names.filter(Boolean).map(documentedFamily).filter(Boolean));
  return families.size === 1 ? [...families][0] : null;
}

function optionId(row) {
  const marked = row.matches(markedOption) ? row : row.querySelector(markedOption);
  return marked?.getAttribute('data-model-id') || marked?.getAttribute('data-model-slug') ||
    row.querySelector('[data-model-selection-label]')?.getAttribute('data-model-selection-label') ||
    marked?.getAttribute('data-testid')?.match(/^model-(?:switcher|option)-(.+)$/)?.[1] || '';
}

// Some deployments expose only radio choices, with no picker-specific trigger
// or list marker. Require multiple explicitly named model choices in that popup.
function hasModelChoices(menu) {
  if (!menu.matches('[role="menu"],[role="listbox"]') || menu.getAttribute('aria-label')) return false;
  const ids = new Set();
  for (const row of menu.querySelectorAll('[role="menuitemradio"],[role="option"]')) {
    if (row.closest('[role="menu"],[role="listbox"]') !== menu || !visible(row)) continue;
    const key = modelKey(labelOf(row));
    if (/^(?:gpt-\d+(?:\.\d+)?[a-z]?(?:-[a-z0-9]+)*|o\d+(?:-[a-z0-9]+)*)$/.test(key)) ids.add(key);
    if (ids.size >= 2) return true;
  }
  return false;
}

function optionsIn(menu, family, boundaries) {
  const options = [];
  for (const row of menu.querySelectorAll(rowSelector)) {
    if (row.closest(boundaries) !== menu || row.closest('[data-model-picker-power-slider]') || !visible(row)) continue;
    const parentRow = row.parentElement.closest(rowSelector);
    if (parentRow && parentRow !== menu && menu.contains(parentRow)) continue;
    const id = optionId(row);
    let label = labelOf(row);
    const ariaLabel = row.getAttribute('aria-label');
    if (ariaLabel && !looksLikeModel(label) && looksLikeModel(ariaLabel)) label = ariaLabel;
    if (!label || row.matches(namedTrigger)) continue;
    if (row.hasAttribute('aria-haspopup') && !id && !looksLikeModel(label)) continue;
    const choice = row.matches('[role="option"],[role="menuitemradio"],[role="radio"],[aria-checked],[aria-selected]');
    if (!id && !looksLikeModel(label) && !choice) continue;
    if (!id && /^(?:configure|settings|more models|legacy models|older models|vanhemmat mallit|asetukset|back|takaisin)$/i.test(label)) continue;
    const group = row.closest('[role="group"]');
    options.push({
      row, id, label, family: (group && familyOf(group)) || family,
      selectable: !row.closest(':disabled,[aria-disabled="true"],[data-disabled]'),
      automatic: /automatically (?:chooses|selects|routes|switches) (?:between |to |the |a )/i.test(row.innerText),
    });
  }
  return options;
}

export function readPickers(lastOpener, owners, activeMenus) {
  // An ARIA-controlled panel may be a plain div, including outside a portal.
  const ids = new Set();
  const triggers = new Set([lastOpener, ...document.querySelectorAll(namedTrigger),
    ...Array.from(activeMenus, menu => owners.get(menu))]);
  for (const trigger of triggers) {
    if (!trigger?.isConnected || trigger.getAttribute('aria-expanded') === 'false') continue;
    for (const id of (trigger.getAttribute('aria-controls') ?? '').split(/\s+/)) {
      if (id) ids.add('#' + CSS.escape(id));
    }
  }
  const boundaries = [menuSelector, ...ids].join(',');
  const recognized = new Map();
  activeMenus.clear();
  const lists = [];
  for (const menu of document.querySelectorAll(boundaries)) {
    if (menu.closest(outsidePicker) || !visible(menu)) continue;
    const parent = recognized.get(menu.parentElement?.closest(boundaries));
    const owner = findOwner(menu, owners.get(menu) ?? lastOpener) ?? parent?.owner;
    const named = menu.matches(namedMenu) || pickerName(menu.getAttribute('aria-label') ?? '');
    if (!named && !owner && !parent && !menu.querySelector(markedOption) && !hasModelChoices(menu)) continue;
    if (owner) owners.set(menu, owner);
    const family = familyOf(menu) || parent?.family || (owner && documentedFamily(labelOf(owner)));
    recognized.set(menu, { owner, family });
    activeMenus.add(menu);
    const options = optionsIn(menu, family, boundaries);
    if (options.length) lists.push(options);
  }
  return lists;
}
