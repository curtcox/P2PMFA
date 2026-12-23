/**
 * Every address the app opens, in one table: the pattern, its screen, and whether it works before
 * setup. The first match wins. docs/links.md and the panel routes in disclosures/ are checked
 * against this table by routes.test.js.
 */
import { PAIR_ID_PATTERN } from './core/protocol.js';
import { homeScreen, setupScreen } from './screens/home.js';
import { pairScreen } from './screens/pair.js';
import { pairViewScreen } from './screens/pairview.js';
import { checkScreen } from './screens/checks.js';
import { gridScreen } from './screens/grid.js';
import { aboutScreen } from './screens/about.js';
import { limitsScreen } from './screens/limits.js';
import { responseScreen } from './screens/response.js';
import { evidenceExportScreen, evidenceOpenScreen } from './screens/evidence.js';
import { disclosuresScreen } from './screens/disclosures.js';
import { promptsScreen } from './screens/prompts.js';
import { redFlagsScreen } from './screens/redflags.js';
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
import { callLogScreen } from './screens/call-log.js';
import { unlockSettingsScreen } from './screens/unlock.js';

const IDS = { ':pair': `(${PAIR_ID_PATTERN})`, ':sheet': '([0-9a-f]{8})' };
/** Marks a route that opens before this person has given their name. */
const SETUP_FREE = true;

/** `path` is a regular expression for everything after '#', where :pair and :sheet capture an ID. */
const route = (path, open, setupFree = false) => Object.freeze({
  pattern: new RegExp(`^#${path.replace(/:(pair|sheet)\b/g, (id) => IDS[id])}$`), open, setupFree,
  // The part before any choice or question mark, with no ID in it: what a problem report may hold.
  screen: path.split('(')[0],
});

export const ROUTES = Object.freeze([
  route('/', () => homeScreen()),
  route('/call-log', () => callLogScreen(), SETUP_FREE),
  route(String.raw`/check(?:\?.*)?`, () => linkCheckScreen(), SETUP_FREE),
  route(String.raw`/sign-link(?:\?.*)?`, () => signLinkScreen()),
  route(String.raw`/verify-link(?:\?.*)?`, () => verifyLinkScreen()),
  route('/p/:pair/answer-link', m => answerLinkScreen(m[1])),
  route('/account-circle', () => accountCircleScreen()),
  route('/evidence/publish', () => evidencePublishScreen()),
  route('/tokens', () => tokensScreen(), SETUP_FREE),
  route('/payment-change', () => paymentChangeScreen(), SETUP_FREE),
  route('/office', () => officeScreen()),
  route('/meeting', () => meetingScreen()),
  route('/listen', () => listenScreen(), SETUP_FREE),
  route('/guarded-line', () => guardedLineScreen(), SETUP_FREE),
  route('/p/:pair/vouch', m => pairVouchScreen(m[1])),
  route('/vouch', () => vouchOthersScreen()),
  route('/p/:pair/signed-check', m => signedCheckScreen(m[1])),
  route('/p/:pair/receive', m => receiveScreen(m[1])),
  route('/inbox', () => inboxScreen()),
  route('/p/:pair/inbox', m => inboxScreen(m[1])),
  route('/p/:pair/callback', m => callbackScreen(m[1])),
  route('/reminders', () => remindersScreen()),
  route('/practice-publish', () => practiceScreen()),
  route('/p/:pair/presence-setup', m => presenceSetupScreen(m[1])),
  route(String.raw`/slow-down(?:\?from=nfc)?`, () => slowDownScreen(), SETUP_FREE),
  route('/red-flags', () => redFlagsScreen(), SETUP_FREE),
  route('/disclosures', () => disclosuresScreen(), SETUP_FREE),
  route('/evidence', () => evidenceOpenScreen(), SETUP_FREE),
  route('/evidence/export', () => evidenceExportScreen()),
  route('/limits(?:/([0-6]))?', (m) => limitsScreen(m[1] === undefined ? null : Number(m[1]))),
  route('/response', () => responseScreen()),
  route('/unlock-settings', () => unlockSettingsScreen()),
  route('/pair/(start|join)', (m) => pairScreen(m[1])),
  route('/pair', () => pairScreen(null)),
  route('/p/:pair', (m) => pairViewScreen(m[1])),
  route('/p/:pair/alerts', (m) => alertsScreen(m[1])),
  route('/p/:pair/prompts', (m) => promptsScreen(m[1])),
  route(String.raw`/p/:pair/(\w+)(?:\?(drill))?`, (m) => checkScreen(m[1], m[2], m[3] === 'drill')),
  route(String.raw`/grid(?:/:sheet)?(?:/(\w+))?`, (m) => gridScreen(m[1], m[2])),
  route('/about', () => aboutScreen(), SETUP_FREE),
  route('/setup', () => setupScreen(), SETUP_FREE),
]);

/** The route for a location hash, with its captured IDs, or null when no screen has that address. */
export function findRoute(hash) {
  for (const entry of ROUTES) {
    const match = entry.pattern.exec(hash);
    if (match) return { screen: entry.screen, setupFree: entry.setupFree, open: () => entry.open(match) };
  }
  return null;
}
