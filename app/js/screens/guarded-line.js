/**
 * S8 guarded-line setup: builds the settings file for the user's own Twilio Functions, offline.
 * Nothing is saved or sent; the export token appears only on this screen.
 */
import { failed } from '../problem-log.js';
import {
  GUARD_DEFAULT_TTL,
  GUARD_MAX_CIRCLE,
  GUARD_VOICES,
  guardEnvText,
  guardNewToken,
  guardNormalizeNumber,
  guardValidElevenLabsVoice,
  guardValidName,
} from '../guarded-line-config.js';
import { back, button, h, mount, note, onLeave } from '../ui.js';

const MAX_ALLOW = 5;
const SOURCE = 'https://github.com/curtcox/P2PMFA/tree/main/guarded-line';
const KEEP = [[GUARD_DEFAULT_TTL, '1 day'], [3 * GUARD_DEFAULT_TTL, '3 days'], [7 * GUARD_DEFAULT_TTL, '7 days (the most)']];

const field = (label, input, hint) => h('label', {}, label, input, hint ? h('small', { class: 'note' }, hint) : null);
const text = (testid, attrs = {}) => h('input', { type: 'text', autocomplete: 'off', testid, ...attrs });

export function guardedLineScreen() {
  const ownerName = text('gl-owner-name', { maxlength: '30' });
  const ownerNumber = text('gl-owner-number', { inputmode: 'tel', maxlength: '20' });
  const allowRows = [];
  const allowBox = h('div', { testid: 'gl-allow' });
  const addAllow = () => {
    if (allowRows.length >= MAX_ALLOW) return;
    const i = allowRows.length;
    const row = { name: text(`gl-allow-name-${i}`, { maxlength: '30', 'aria-label': `Person ${i + 1} name`, placeholder: 'Name' }), number: text(`gl-allow-number-${i}`, { inputmode: 'tel', maxlength: '20', 'aria-label': `Person ${i + 1} number`, placeholder: 'Phone number' }) };
    allowRows.push(row);
    allowBox.append(h('div', { class: 'word-inputs' }, row.name, row.number));
    if (allowRows.length >= MAX_ALLOW) addAllowButton.disabled = true;
  };
  const addAllowButton = button('Add a person', addAllow, 'quiet', 'gl-allow-add');
  const circle = Array.from({ length: GUARD_MAX_CIRCLE }, (_, i) => text(`gl-circle-${i}`, { inputmode: 'tel', maxlength: '20', 'aria-label': `Circle number ${i + 1}`, placeholder: 'Phone number' }));
  const sync = text('gl-sync', { maxlength: '34', spellcheck: 'false', autocapitalize: 'none', placeholder: 'IS…' });
  const keep = h('select', { testid: 'gl-keep' }, ...KEEP.map(([v, l]) => h('option', { value: String(v) }, l)));
  const voice = h('select', { testid: 'gl-voice' }, ...GUARD_VOICES.map((v) => h('option', { value: v }, v)));
  const askWordsOn = h('input', { type: 'checkbox', testid: 'gl-ask-words' });
  const elevenVoice = text('gl-elevenlabs-voice', { maxlength: '40', spellcheck: 'false', autocapitalize: 'none', placeholder: 'Optional voice ID (10-40 letters/digits)' });
  const guardedNumberInput = text('gl-guarded-number', { inputmode: 'tel', maxlength: '20', placeholder: 'Optional: your Twilio US number' });
  const slowdownOn = h('input', { type: 'checkbox', testid: 'gl-slowdown-webhook' });
  const exportOn = h('input', { type: 'checkbox', testid: 'gl-export' });
  const errors = h('div', { role: 'alert', testid: 'gl-errors' });
  const output = h('div', { testid: 'gl-output' });
  let blobUrl = null;

  const resetOutput = () => {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = null;
    output.replaceChildren();
  };

  const build = () => {
    resetOutput();
    const problems = [];
    const name = ownerName.value.trim();
    if (!guardValidName(name)) problems.push('Your name: use 1 to 30 letters and spaces.');
    const owner = guardNormalizeNumber(ownerNumber.value);
    if (!owner) problems.push('Your phone number: use a US number such as (202) 555-0123.');
    const allow = [];
    allowRows.forEach((row, i) => {
      if (!row.name.value.trim() && !row.number.value.trim()) return;
      const number = guardNormalizeNumber(row.number.value);
      if (!guardValidName(row.name.value) || !number) problems.push(`Person ${i + 1}: give a name and a US number.`);
      else allow.push({ name: row.name.value.trim(), number });
    });
    const circleNumbers = [];
    circle.forEach((input, i) => {
      if (!input.value.trim()) return;
      const number = guardNormalizeNumber(input.value);
      if (!number) problems.push(`Circle number ${i + 1}: use a US number.`);
      else if (number === owner) problems.push(`Circle number ${i + 1} is your own number. Choose someone else.`);
      else if (!circleNumbers.includes(number)) circleNumbers.push(number);
    });
    if (!/^IS[0-9a-f]{32}$/.test(sync.value.trim())) problems.push('Sync service: copy the SID that starts with IS from the Twilio console.');
    const elevenVoiceId = elevenVoice.value.trim();
    if (elevenVoiceId && !guardValidElevenLabsVoice(elevenVoiceId)) problems.push('ElevenLabs voice ID: use 10 to 40 letters and digits, or leave empty.');
    let guardedNumber = '';
    if (guardedNumberInput.value.trim()) {
      guardedNumber = guardNormalizeNumber(guardedNumberInput.value) || '';
      if (!guardedNumber) problems.push('Guarded line Twilio number: use a US number like (202) 555-0100, or leave empty.');
      else if (guardedNumber === owner) problems.push('Guarded line Twilio number must be your Twilio number, not your own phone number.');
    }
    if (slowdownOn.checked && !guardedNumber) problems.push('Physical slow-down button webhook needs your Twilio guarded number above.');
    if (slowdownOn.checked && circleNumbers.length === 0) problems.push('Physical slow-down button webhook needs at least one circle number above.');
    if (problems.length) {
      errors.replaceChildren(h('p', { class: 'error' }, 'Please fix these first:'), h('ul', { class: 'rules' }, ...problems.map((p) => h('li', {}, p))));
      return;
    }
    const exportToken = exportOn.checked ? guardNewToken() : '';
    const slowdownToken = slowdownOn.checked ? guardNewToken() : '';
    let envText;
    try {
      envText = guardEnvText({
        ownerName: name, ownerNumber: owner, allow, circle: circleNumbers, syncService: sync.value.trim(),
        ttl: Number(keep.value), exportToken, voice: voice.value, askForWords: askWordsOn.checked,
        elevenLabsVoiceId: elevenVoiceId, guardedNumber, slowdownToken,
      });
    } catch (error) {
      failed('making guarded line settings', error);
      errors.replaceChildren(h('p', { class: 'error' }, String(error.message || error)));
      return;
    }
    errors.replaceChildren();
    blobUrl = URL.createObjectURL(new Blob([envText], { type: 'text/plain' }));
    const area = h('textarea', { rows: '10', readonly: true, class: 'code-text', testid: 'gl-env', 'aria-label': 'Settings file text' });
    area.value = envText;
    const copied = h('p', { class: 'note', role: 'status', testid: 'gl-copied' });
    output.replaceChildren(h('section', { class: 'sharing-feature' },
      h('h2', {}, 'Your settings file'),
      note('Made on this phone. Nothing was sent. It is not saved here, so save it now.'),
      area,
      h('div', { class: 'actions' },
        h('a', { href: blobUrl, download: 'guarded-line.env', class: 'btn primary', testid: 'gl-download' }, 'Save the settings file'),
        button('Copy the text', async () => {
          try {
            await navigator.clipboard.writeText(envText);
            copied.textContent = 'Copied.';
          } catch {
            area.select();
            copied.textContent = 'Select the text and copy it yourself.';
          }
        }, '', 'gl-copy')),
      copied,
      exportToken ? h('p', { class: 'note warn', testid: 'gl-token-note' }, 'The file holds your transcript password (EXPORT_TOKEN). Save it in your password manager. Anyone with it and your Functions address can read your latest call transcript.') : null,
      slowdownToken ? h('p', { class: 'note warn', testid: 'gl-slowdown-note' }, 'The file holds your physical slow-down button password (SLOWDOWN_TOKEN). Point your button or watch (such as PebbleWatchButton) at POST https://<your-functions-address>/slowdown-webhook with header Authorization: Bearer <SLOWDOWN_TOKEN>. Calls to your circle are limited to once every 10 minutes.') : null,
      h('h2', {}, 'Then'),
      h('ol', { class: 'rules' },
        h('li', {}, 'Put the file in the guarded-line folder and rename it to .env.'),
        h('li', {}, 'Run: twilio serverless:deploy'),
        h('li', {}, 'In the Twilio console, set your number\'s "A call comes in" to https://<your-functions-address>/incoming (POST).'),
        h('li', {}, 'Call it from another phone and practise with a scenario script.'),
        h('li', {}, 'Review downloaded transcripts or build automatic Cronly check settings on the ', h('a', { href: '#/call-log' }, 'Call log monitor'), ' screen.'))));
  };

  const clear = () => {
    resetOutput();
    errors.replaceChildren();
    for (const input of [ownerName, ownerNumber, sync, elevenVoice, guardedNumberInput, ...circle, ...allowRows.flatMap((r) => [r.name, r.number])]) input.value = '';
    askWordsOn.checked = false;
    slowdownOn.checked = false;
    exportOn.checked = false;
  };

  addAllow();
  const shown = mount('Guarded line setup', back(),
    h('h1', {}, 'Guarded line: a phone number that screens calls for you'),
    note('Settings are made on this device and shown for you to save. Nothing is saved or sent.'),
    h('p', {}, 'You give people this number instead of your own. It runs on your own Twilio account, in the United States. Every caller first hears that the call is screened and turned into text. If a warning sign is heard, the caller is put on hold, you are told privately, and people you choose can be called to join.'),
    h('ul', { class: 'rules' },
      h('li', {}, 'You pay Twilio directly: the number, call minutes and live transcription.'),
      h('li', {}, 'Tell the people in your circle before adding them.'),
      h('li', {}, 'It can miss scams and mis-hear words. It never decides for you.')),
    h('p', {}, h('a', { href: SOURCE, rel: 'noopener' }, 'Full instructions and the code to deploy')),
    h('h2', {}, 'About you'),
    field('Your name, as the screener says it', ownerName),
    field('Your real phone number', ownerNumber, 'Calls are passed to this phone.'),
    h('h2', {}, 'People who skip the "who are you?" question'),
    note('Caller ID can be faked, so you will still be reminded to ask for their words.'),
    allowBox,
    addAllowButton,
    h('h2', {}, 'Circle: called if a warning sign is heard'),
    note('Up to three numbers. Optional.'),
    ...circle,
    h('h2', {}, 'Twilio and keeping text'),
    field('Twilio Sync service SID', sync, 'Create a Sync service in the Twilio console and copy its SID.'),
    field('Keep call text for', keep),
    field('Screener voice (Twilio)', voice),
    h('label', { class: 'pair-link' }, askWordsOn, ' Ask every caller (including saved numbers) for code words before ringing me'),
    field('Optional: ElevenLabs voice ID for fixed screening prompts', elevenVoice, 'Paste your ElevenLabs API key directly into .env afterwards; this app never handles your key. Only fixed screening sentences are sent.'),
    field('Optional: your Twilio guarded phone number', guardedNumberInput, 'Needed only if you turn on the physical slow-down button webhook below.'),
    h('label', { class: 'pair-link' }, slowdownOn, ' Enable a physical slow-down button webhook (H6 / PebbleWatchButton — makes a password)'),
    h('label', { class: 'pair-link' }, exportOn, ' Let me download or review call transcripts afterwards (makes a password)'),
    h('div', { class: 'actions' },
      button('Make my settings file', build, 'primary', 'gl-build'),
      button('Clear this screen', clear, 'quiet', 'gl-clear')),
    errors,
    output);
  if (shown) onLeave(clear);
}
