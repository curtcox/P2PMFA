/** Tiny DOM helpers. Text is always set as text, never as HTML. */
import { WORDS } from './core/words.js';

/**
 * h('button', { class: 'big', onclick, testid: 'x' }, 'Label', child)
 * @returns {HTMLElement}
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'testid') el.dataset.testid = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

let cleanup = [];
/** Registers a function to run when the screen changes (stop camera, timers). */
export const onLeave = (fn) => cleanup.push(fn);

let routeHash = null;
let screensLocked = false;
export const resumeScreens = () => { screensLocked = false; };
/** Lock immediately and block late async screen renders until authentication succeeds. */
export function mountLocked(title, ...nodes) {
  screensLocked = false;
  routeHash = location.hash || '#/';
  mount(title, ...nodes);
  screensLocked = true;
}
/** Called by the router before each route, so a slow screen for an old address cannot draw over a newer one. */
export const startRoute = () => { routeHash = location.hash || '#/'; };

/** Replaces the main area with a screen. The first heading receives focus for screen readers. */
export function mount(title, ...nodes) {
  if (screensLocked) return false;
  if (routeHash !== null && (location.hash || '#/') !== routeHash) return false;
  for (const fn of cleanup.splice(0)) {
    try {
      fn();
    } catch {
      // Best effort.
    }
  }
  const main = document.getElementById('main');
  main.replaceChildren(...nodes.flat().filter(Boolean));
  document.title = title ? `${title} · P2PMFA` : 'P2PMFA';
  const heading = main.querySelector('h1, h2');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  window.scrollTo(0, 0);
  return true;
}

export const go = (hash) => {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
};

export const button = (label, onclick, cls = '', testid) => h('button', { type: 'button', class: `btn ${cls}`.trim(), onclick, testid }, label);
export const link = (label, hash, cls = '', testid) => h('a', { href: hash, class: `btn ${cls}`.trim(), testid }, label);
export const back = (hash = '#/') => h('a', { href: hash, class: 'back', testid: 'back' }, '‹ Back');

/** Words shown large, one per line on narrow screens. */
export const wordsBlock = (words, testid) => h('p', { class: 'words', testid, 'aria-live': 'polite' }, ...words.map((w) => h('span', {}, w)));

let datalistAdded = false;
function ensureDatalist() {
  if (datalistAdded) return;
  datalistAdded = true;
  document.body.append(h('datalist', { id: 'wordlist' }, ...WORDS.map((w) => h('option', { value: w }))));
}

/** n word boxes with autocomplete from the word list. Returns { el, read() }. */
export function wordInputs(n, testid) {
  ensureDatalist();
  const inputs = Array.from({ length: n }, (_, i) =>
    h('input', { type: 'text', list: 'wordlist', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', 'aria-label': `Word ${i + 1}`, testid: `${testid}-${i}`, class: 'word-input' }));
  inputs.forEach((input, i) => input.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && inputs[i + 1]) {
      e.preventDefault();
      inputs[i + 1].focus();
    }
  }));
  return { el: h('div', { class: 'word-inputs' }, ...inputs), read: () => inputs.map((x) => x.value.trim().toLowerCase()), focus: () => inputs[0].focus() };
}

export const note = (text, cls = '') => h('p', { class: `note ${cls}`.trim() }, text);

export function formatDate(ms) {
  return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export const TRUST = {
  'in-person': { label: 'Paired in person', cls: 'trust-high' },
  'remote-vouched': { label: 'Paired at a distance, vouched by a trusted person', cls: 'trust-mid' },
  remote: { label: 'Paired at a distance (lower trust)', cls: 'trust-low' },
};

export const trustBadge = (trust, vouchedBy = null) => {
  const label = trust === 'remote-vouched' && vouchedBy?.name
    ? `Paired at a distance, vouched by ${vouchedBy.name}`
    : (TRUST[trust]?.label || trust);
  return h('span', { class: `badge ${TRUST[trust]?.cls || ''}`, testid: 'trust' }, label);
};
