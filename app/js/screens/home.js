import { cleanName } from '../messages.js';
import { allHistory, getSetting, listGrids, listPairs, setSetting } from '../store.js';
import { button, go, h, link, mount, note, trustBadge } from '../ui.js';
import { listSavedAlerts } from '../saved-alerts.js';
import { RELATIONS, relationOf } from '../relations.js';
import { OFFICE_SETTING, officeOf } from '../office.js';

export async function setupScreen() {
  const current = (await getSetting('myName')) || '';
  const input = h('input', { type: 'text', value: current, maxlength: '40', autocomplete: 'given-name', testid: 'my-name', 'aria-describedby': 'name-help' });
  const save = async () => {
    const name = cleanName(input.value);
    if (!name) return input.focus();
    await setSetting('myName', name);
    go('#/');
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  mount('Welcome',
    h('h1', {}, current ? 'Your name' : 'Welcome'),
    !current && h('p', {}, 'This app helps you and the people you trust prove it is really you, on any call or message.'),
    h('label', {}, 'What do the people you will pair with call you?', input),
    h('p', { id: 'name-help', class: 'note' }, 'For example "Grandma" or "Sam". It is shown only to the people you pair with.'),
    button('Save', save, 'primary', 'save-name'),
    note('Pairing and code checks stay on this device. Online alerts need your separate consent.'),
    link('What this app sends', '#/disclosures', '', 'disclosures'));
}

const lastCheck = (history, pairId) => history.filter((x) => x.pairId === pairId).sort((a, b) => b.at - a.at)[0];
const DAY = 24 * 3600 * 1000;

export async function homeScreen() {
  const requestedHash = location.hash;
  const [pairs, grids, history, myName, officeSetting] = await Promise.all([listPairs(), listGrids(), allHistory(), getSetting('myName'), getSetting(OFFICE_SETTING)]);
  const office = officeOf(officeSetting);
  const unread = (await listSavedAlerts().catch(() => [])).filter(row => !row.read).length;
  if (location.hash !== requestedHash) return;
  const items = pairs.map((p) => {
    const last = lastCheck(history, p.id);
    const stale = !last || Date.now() - last.at > 30 * DAY;
    return h('li', {},
      h('a', { href: `#/p/${p.id}`, class: 'pair-link', testid: `pair-${p.name}` },
        h('strong', {}, p.name), ' ', trustBadge(p.trust, p.vouchedBy),
        RELATIONS[relationOf(p)].short && [' ', h('span', { class: 'badge', testid: 'relation-badge' }, RELATIONS[relationOf(p)].short)],
        h('small', {}, stale ? 'No practice in the last month' : 'Practised recently')));
  });
  mount('',
    h('h1', {}, `Hello, ${myName}`),
    office && link(`Office device for ${office.name}: log and settings`, '#/office', '', 'office-banner'),
    link(unread ? `Saved alerts: ${unread} unread` : 'Read saved alerts on this device', '#/inbox', unread ? 'primary' : '', 'inbox-go'),
    pairs.length
      ? [h('h2', {}, 'Your people'), h('p', { class: 'note' }, 'Tap a name to check them, or to show your words.'), h('ul', { class: 'pairs', testid: 'pairs' }, ...items)]
      : h('p', {}, 'You have not paired with anyone yet. Pair with each person you want to be able to check, ideally in person.'),
    h('div', { class: 'actions' },
      link('Pair with someone', '#/pair', 'primary', 'pair-new'),
      link(grids.length ? 'Paper code sheets' : 'Paper sheet for someone without a smartphone', '#/grid', '', 'grids')),
    h('h2', {}, 'If a call or message feels wrong'),
    link('Slow down: pause this call or message', '#/slow-down', 'primary', 'slow-down-go'),
    link('Check a suspicious message or call', '#/red-flags', '', 'red-flags-go'),
    link('Review saved call logs and transcripts', '#/call-log', '', 'call-log-go'),
    link('Listen to a call on speaker for warning signs', '#/listen', '', 'listen-go'),
    link('I may have paid or shared something: get help now', '#/response', '', 'response'),
    h('ol', { class: 'rules' },
      h('li', {}, 'Hang up and call back on the number you already have.'),
      h('li', {}, 'Whoever made contact proves who they are first.'),
      h('li', {}, 'Any request for money, a code or a secret means: check, and wait.')),
    h('h2', {}, 'Plan on a quiet day'),
    link('Optional practice reminders', '#/reminders', '', 'reminders-go'),
    link('Set up or review an account circle', '#/account-circle', '', 'account-circle-go'),
    link('PRACTICE: approvals and waits', '#/practice-publish', '', 'practice-go'),
    link('Limits checkup', '#/limits', '', 'limits'),
    link('Tokens and helpful devices (NFC, security keys)', '#/tokens', '', 'tokens-go'),
    link('Guarded line: a number that screens calls', '#/guarded-line', '', 'guarded-line-go'),
    link('At work: check a payment change', '#/payment-change', '', 'payment-change-go'),
    link('At work: check people in a meeting', '#/meeting', '', 'meeting-go'),
    !office && link('Office device: for a bank or business', '#/office', 'quiet', 'office-go'),
    link('Open encrypted notes someone gave me', '#/evidence', '', 'evidence'),
    link('What this app sends', '#/disclosures', '', 'disclosures'),
    h('footer', {}, h('a', { href: '#/about', testid: 'about' }, 'About this app and what it sends'), ' · ', h('a', { href: '#/setup' }, 'Change your name')));
}
