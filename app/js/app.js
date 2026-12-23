/** Local ID app with optional, explicitly consented provider alerts. */
import { getMyName } from './profile.js';
import { requestPersistence } from './store.js';
import { mount, h, startRoute } from './ui.js';
import { setupScreen } from './screens/home.js';
import { initializeUnlock, lockDevice, requireUnlock } from './screens/unlock.js';
import { initializeBackgroundAlerts } from './background-alerts.js';
import { captureLinkCallback } from './link-callback.js';
import { unknownLinkScreen } from './screens/not-found.js';
import { findRoute } from './routes.js';
import { failed, screenOpened } from './problem-log.js';
import { startReports } from './problem-reports.js';
import { APP_VERSION } from './screens/about.js';

let showing = null, turn = 0;
/**
 * Shows one address at a time. A screen still opening for an old address is refused by mount()
 * until startRoute() names the new one, so wait for it; never long enough to block the person.
 */
async function route() {
  const mine = ++turn;
  if (showing) {
    await Promise.race([showing, new Promise((resolve) => setTimeout(resolve, 2000))]);
    if (mine !== turn) return;
  }
  const current = showRoute();
  showing = current;
  await current;
  if (showing === current) showing = null;
}

async function showRoute() {
  const hash = location.hash || '#/';
  const moved = () => (location.hash || '#/') !== hash;
  startRoute();
  try {
    const callbackIssue = captureLinkCallback();
    if (callbackIssue) {
      mount('Signed link', h('h1', {}, 'This link could not be used'), h('p', { class: 'note' }, callbackIssue.error.message), h('a', { href: '#/', class: 'btn' }, 'Go to the start'));
      return;
    }
    if (requireUnlock()) return;
    const matched = findRoute(hash);
    screenOpened(matched?.screen ?? 'unknown');
    if (!matched) return unknownLinkScreen();
    const named = await getMyName();
    if (moved()) return;
    if (!named && !matched.setupFree) return await setupScreen();
    return await matched.open();
  } catch (error) {
    console.error(error);
    failed('opening a screen', error, { unexpected: true });
    mount('Problem', h('h1', {}, 'Something went wrong'), h('p', {}, String(error.message || error)), h('a', { href: '#/', class: 'btn' }, 'Go to the start'));
  }
}

function checkSupport() {
  const missing = [];
  if (!globalThis.crypto?.subtle) missing.push('secure cryptography');
  if (!globalThis.indexedDB) missing.push('local storage');
  return missing;
}

async function start() {
  startReports({ version: APP_VERSION });
  captureLinkCallback();
  const missing = checkSupport();
  if (missing.length) {
    mount('Not supported', h('h1', {}, 'This browser cannot run the app'), h('p', {}, `It is missing: ${missing.join(', ')}. Please update your browser, or open this page in Safari, Chrome, Edge or Firefox.`));
    return;
  }
  window.addEventListener('hashchange', route);
  await initializeUnlock();
  document.addEventListener('visibilitychange', () => { if (document.hidden) lockDevice(); });
  window.addEventListener('pagehide', lockDevice);
  window.addEventListener('pageshow', (event) => { if (event.persisted) lockDevice(); });
  await route();
  requestPersistence().catch(() => {});
  initializeBackgroundAlerts().catch(() => {});
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('./sw.js', { type: 'module' }).catch(() => {});
}

start().catch((error) => {
  console.error(error);
  failed('starting', error, { unexpected: true });
  mount('Saved data could not be opened', h('h1', {}, 'Your saved data could not be opened'),
    h('p', {}, String(error.message || error)),
    h('p', {}, 'Your saved data has not been deleted.'),
    h('button', { type: 'button', class: 'btn', onclick: () => location.reload() }, 'Reload this app'));
});
