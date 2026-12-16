/** Local ID app with optional, explicitly consented provider alerts. */
import { getSetting, requestPersistence } from './store.js';
import { mount, h, startRoute } from './ui.js';
import { homeScreen, setupScreen } from './screens/home.js';
import { pairScreen } from './screens/pair.js';
import { pairViewScreen } from './screens/pairview.js';
import { checkScreen } from './screens/checks.js';
import { gridScreen } from './screens/grid.js';
import { aboutScreen } from './screens/about.js';
import { initializeUnlock, lockDevice, requireUnlock, unlockSettingsScreen } from './screens/unlock.js';
import { limitsScreen } from './screens/limits.js';
import { responseScreen } from './screens/response.js';
import { evidenceExportScreen, evidenceOpenScreen } from './screens/evidence.js';
import { disclosuresScreen } from './screens/disclosures.js';
import { promptsScreen } from './screens/prompts.js';
import { redFlagsScreen } from './screens/redflags.js';
import { initializeBackgroundAlerts } from './background-alerts.js';
import { alertsScreen } from './screens/alerts.js';
import { practiceScreen } from './screens/practice.js';
import { presenceSetupScreen } from './screens/presence.js';
import { slowDownScreen } from './screens/slowdown.js';
import { remindersScreen } from './screens/reminders.js';
import { callbackScreen } from './screens/callback.js';
import { inboxScreen } from './screens/inbox.js';
import { receiveScreen } from './screens/receive.js';
import { signedCheckScreen } from './screens/signed-check.js';
import { pairVouchScreen, vouchOthersScreen } from './screens/vouch.js';
import { tokensScreen } from './screens/tokens.js';
import { listenScreen } from './screens/listen.js';
import { guardedLineScreen } from './screens/guarded-line.js';
import { evidencePublishScreen } from './screens/evidence-publish.js';
import { paymentChangeScreen } from './screens/payment-change.js';
import { officeScreen } from './screens/office.js';
import { meetingScreen } from './screens/meeting.js';

import { accountCircleScreen } from './screens/account-circle.js';
import { linkCheckScreen, answerLinkScreen } from './screens/link-check.js';
import { signLinkScreen, verifyLinkScreen } from './screens/link-sign.js';
import { captureLinkCallback } from './link-callback.js';
import { callLogScreen } from './screens/call-log.js';
import { unknownLinkScreen } from './screens/not-found.js';

const routes = [
  [/^#\/$/, () => homeScreen()],
  [/^#\/call-log$/, () => callLogScreen()],
  [/^#\/check(?:\?.*)?$/, () => linkCheckScreen()],
  [/^#\/sign-link(?:\?.*)?$/, () => signLinkScreen()],
  [/^#\/verify-link(?:\?.*)?$/, () => verifyLinkScreen()],
  [/^#\/p\/([0-9a-f]{32})\/answer-link$/, m => answerLinkScreen(m[1])],
  [/^#\/account-circle$/, () => accountCircleScreen()],
  [/^#\/evidence\/publish$/, () => evidencePublishScreen()],
  [/^#\/tokens$/, () => tokensScreen()],
  [/^#\/payment-change$/, () => paymentChangeScreen()],
  [/^#\/office$/, () => officeScreen()],
  [/^#\/meeting$/, () => meetingScreen()],
  [/^#\/listen$/, () => listenScreen()],
  [/^#\/guarded-line$/, () => guardedLineScreen()],
  [/^#\/p\/([0-9a-f]{32})\/vouch$/, m => pairVouchScreen(m[1])],
  [/^#\/vouch$/, () => vouchOthersScreen()],
  [/^#\/p\/([0-9a-f]{32})\/signed-check$/, m => signedCheckScreen(m[1])],
  [/^#\/p\/([0-9a-f]{32})\/receive$/, m => receiveScreen(m[1])],
  [/^#\/inbox$/, () => inboxScreen()],
  [/^#\/p\/([0-9a-f]{32})\/inbox$/, m => inboxScreen(m[1])],
  [/^#\/p\/([0-9a-f]{32})\/callback$/, m => callbackScreen(m[1])],
  [/^#\/reminders$/, () => remindersScreen()],
  [/^#\/practice-publish$/, () => practiceScreen()],
  [/^#\/p\/([0-9a-f]{32})\/presence-setup$/, m => presenceSetupScreen(m[1])],
  [/^#\/slow-down(?:\?from=nfc)?$/, () => slowDownScreen()],
  [/^#\/red-flags$/, () => redFlagsScreen()],
  [/^#\/disclosures$/, () => disclosuresScreen()],
  [/^#\/evidence$/, () => evidenceOpenScreen()],
  [/^#\/evidence\/export$/, () => evidenceExportScreen()],
  [/^#\/limits(?:\/([0-6]))?$/, (m) => limitsScreen(m[1] === undefined ? null : Number(m[1]))],
  [/^#\/response$/, () => responseScreen()],
  [/^#\/unlock-settings$/, () => unlockSettingsScreen()],
  [/^#\/pair\/(start|join)$/, (m) => pairScreen(m[1])],
  [/^#\/pair$/, () => pairScreen(null)],
  [/^#\/p\/([0-9a-f]{32})$/, (m) => pairViewScreen(m[1])],
  [/^#\/p\/([0-9a-f]{32})\/alerts$/, (m) => alertsScreen(m[1])],
  [/^#\/p\/([0-9a-f]{32})\/prompts$/, (m) => promptsScreen(m[1])],
  [/^#\/p\/([0-9a-f]{32})\/(\w+)(?:\?(drill))?$/, (m) => checkScreen(m[1], m[2], m[3] === 'drill')],
  [/^#\/grid(?:\/([0-9a-f]{8}))?(?:\/(\w+))?$/, (m) => gridScreen(m[1], m[2])],
  [/^#\/about$/, () => aboutScreen()],
  [/^#\/setup$/, () => setupScreen()],
];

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
    const publicRoute = ['#/setup', '#/about', '#/evidence', '#/disclosures', '#/slow-down', '#/slow-down?from=nfc', '#/red-flags', '#/call-log', '#/tokens', '#/listen', '#/guarded-line', '#/payment-change'].includes(hash) || /^#\/check(?:\?|$)/.test(hash);
    const matched = routes.find(([re]) => re.test(hash));
    if (!matched) return unknownLinkScreen();
    const named = await getSetting('myName');
    if (moved()) return;
    if (!named && !publicRoute) return await setupScreen();
    return await matched[1](matched[0].exec(hash));
  } catch (error) {
    console.error(error);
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
  mount('Saved data could not be opened', h('h1', {}, 'Your saved data could not be opened'),
    h('p', {}, String(error.message || error)),
    h('p', {}, 'Your saved data has not been deleted.'),
    h('button', { type: 'button', class: 'btn', onclick: () => location.reload() }, 'Reload this app'));
});
