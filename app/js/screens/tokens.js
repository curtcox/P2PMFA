/**
 * Off-the-shelf tokens and physical triggers (master plan §6.4, H3–H6, H8).
 * Works completely offline: builds app links for NFC tags, optionally writes NDEF URL records via
 * Web NFC when available, and links to FIDO2 security-key unlock and paper code sheets.
 */
import { failed } from '../problem-log.js';
import { PAIR_ID_PATTERN } from '../core/protocol.js';
import { qrSvg } from '../qr.js';
import { listPairs } from '../pairs.js';
import { back, button, h, link, mount, note } from '../ui.js';

const PAIR_TARGET = new RegExp(`^(check|callback):(${PAIR_ID_PATTERN})$`);

export function buildTokenUrl(origin, target) {
  const base = origin.replace(/\/+$/, '');
  if (target === 'slow-down') return `${base}/#/slow-down`;
  if (target === 'red-flags') return `${base}/#/red-flags`;
  if (target === 'response') return `${base}/#/response`;
  const forPair = PAIR_TARGET.exec(target);
  if (forPair) return `${base}/#/p/${forPair[2]}/${forPair[1]}`;
  return `${base}/#/slow-down`;
}

export async function tokensScreen() {
  const pairs = await listPairs();
  const options = [
    ['slow-down', 'Slow down: 10-minute pause and hang-up script'],
    ['red-flags', 'Check a suspicious message or call'],
    ['response', 'I may have paid or shared something: get help now'],
    ...pairs.flatMap((p) => [
      [`check:${p.id}`, `Check ${p.name}'s words`],
      [`callback:${p.id}`, `Ask ${p.name} to call back`],
    ]),
  ];

  const select = h('select', { testid: 'token-target', 'aria-label': 'What tapping the NFC tag should open' },
    ...options.map(([value, label]) => h('option', { value }, label)));
  const urlInput = h('input', { type: 'text', readonly: true, class: 'code-text', testid: 'token-url', 'aria-label': 'Link to write to the NFC tag' });
  const qrBox = h('div', { testid: 'token-qr' });
  const status = h('p', { class: 'note', role: 'status', testid: 'token-status' });

  const renderTarget = () => {
    const url = buildTokenUrl(location.origin, select.value);
    urlInput.value = url;
    qrBox.replaceChildren(qrSvg(url, 'NFC tag link QR code'));
    status.textContent = '';
  };
  select.addEventListener('change', renderTarget);
  renderTarget();

  const copyBtn = button('Copy link for NFC writer app', async () => {
    try {
      await navigator.clipboard.writeText(urlInput.value);
      status.textContent = 'Link copied. Paste it as a URL record in your NFC writer app.';
    } catch {
      urlInput.select();
      status.textContent = 'Select and copy the link above.';
    }
  }, 'primary', 'token-copy');

  const hasWebNfc = typeof globalThis.NDEFReader === 'function';
  let writing = false;
  const writeBtn = hasWebNfc && button('Write directly to an NFC tag now', async () => {
    if (writing) return;
    writing = true;
    writeBtn.disabled = true;
    status.textContent = 'Hold the back of your phone against a blank NFC tag…';
    try {
      const reader = new globalThis.NDEFReader();
      await reader.write({ records: [{ recordType: 'url', data: urlInput.value }] });
      status.textContent = 'Written! Tap the tag with your phone to test that it opens the right screen.';
    } catch (e) {
      failed('writing an NFC tag', e);
      status.textContent = `Could not write to the NFC tag: ${e?.message || 'try again or use an NFC writer app.'}`;
    } finally {
      writing = false;
      writeBtn.disabled = false;
    }
  }, '', 'token-nfc-write');

  mount('Tokens and helpful devices', back(),
    h('h1', {}, 'Tokens and helpful devices'),
    h('p', {}, 'Off-the-shelf items you can buy anywhere to make slowing down and checking easier. Nothing on this screen sends data over the internet.'),

    h('h2', {}, '1. NFC slow-down tags (about $1 each)'),
    h('p', {}, 'Stick an NFC sticker by your chair, landline phone, or fridge. Tapping your phone against the sticker opens the slow-down screen right away — no app search needed.'),
    h('label', {}, 'What should tapping this tag open?', select),
    h('label', {}, 'Link to put on the tag', urlInput),
    qrBox,
    h('div', { class: 'actions' }, copyBtn, writeBtn),
    status,
    h('ol', { class: 'rules' },
      h('li', {}, 'On Android Chrome you can write directly above, or use any free NFC writer app.'),
      h('li', {}, 'On iPhone, open a free NFC writer app (such as NFC Tools), choose Write → Add a URL record, paste the link above, and hold the phone to the sticker.'),
      h('li', {}, 'Never write passwords, PINs, or pair secrets onto an NFC tag. Only store a plain link like the one above.'),
      h('li', {}, 'For proving a physical token is present, use a tap-unique tag (NTAG 424 DNA class) so the tag cannot simply be cloned.')),

    h('h2', {}, '2. Hardware security keys (FIDO2, about $15–$35)'),
    h('p', {}, 'A USB or NFC security key can lock this app on your device and protect email or financial accounts. You can also keep a backup key in another trusted person’s home (split custody).'),
    link('Set up device or security-key unlock', '#/unlock-settings', '', 'tokens-unlock'),

    h('h2', {}, '3. For someone who will not use a smartphone'),
    h('p', {}, 'Print a one-time paper code sheet (free, works on any landline call) or consider an NFC-programmable display token card for rotating codes.'),
    link('Paper code sheets', '#/grid', '', 'tokens-grid'),

    h('h2', {}, '4. Physical slow-down buttons and landline blockers'),
    h('ul', { class: 'rules' },
      h('li', {}, h('strong', {}, 'Smartwatch or Bluetooth button (H6): '), 'Set a shortcut or button (such as PebbleWatchButton, Apple Shortcuts, or a Bluetooth button) to open your slow-down link, or to send POST https://<your-guarded-line-address>/slowdown-webhook with Authorization: Bearer <SLOWDOWN_TOKEN> to ask your circle to call you back (limited to once every 10 minutes).'),
      h('li', {}, h('strong', {}, 'Landline call blocker with an allow-list ($30–$100): '), 'Lets saved family, friends, and doctors ring through while blocking unknown callers. No app setup needed.')),
    link('Set up guarded line and slow-down button webhook', '#/guarded-line', 'quiet', 'tokens-guarded-line'),
    note('These physical tools make stopping easier, but no device can block every scam by itself. Always rely on your family rules and calling back on a number you already had.'),
    link('Back to the start', '#/', 'quiet'));
}
