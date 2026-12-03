import { GUIDE_SOURCES, PAYMENT_HELP, RESPONSE_STEPS, responseText } from '../safety-guides.js';
import { getSetting, setSetting } from '../store.js';
import { back, button, formatDate, go, h, link, mount, note, onLeave } from '../ui.js';

export async function responseScreen() {
  const record = await getSetting('responseNotes');
  const error = h('p', { role: 'alert', testid: 'response-error' });
  let busy = false;
  const save = async (value) => {
    if (busy) return;
    busy = true;
    try { await setSetting('responseNotes', value); go('#/response'); }
    catch { busy = false; error.textContent = 'Your notes were not saved. Please try again.'; }
  };
  const help = h('p', { testid: 'payment-help' }, PAYMENT_HELP.bank);
  const method = h('select', { testid: 'payment-method', 'aria-label': 'How did you pay?', onchange: () => { help.textContent = PAYMENT_HELP[method.value]; } },
    ...Object.entries({ bank: 'Bank, wire, card or payment app', gift: 'Gift card', crypto: 'Cryptocurrency', cash: 'Cash or gold', none: 'I have not paid' }).map(([value, label]) => h('option', { value }, label)));
  const intro = [back(), h('h1', {}, 'Get help after a possible scam'),
    h('p', { class: 'big' }, 'You did the right thing by stopping. Act now, even if you are not sure.'),
    h('h2', {}, 'First: contact whoever handled the payment'), method, help,
    h('p', {}, 'Use a number on your card or statement, or the provider’s own app. Ask for the fraud team. Ask whether they can stop, recall or reverse it. There is no promise of getting money back.'),
    note('If someone is in danger now, call your local emergency number.'),
    note('No one is alerted by this screen. Call someone you choose yourself.')];
  const sources = [h('h2', {}, 'US reporting websites (need internet)'),
    ...[['FBI: report internet crime', 'https://www.ic3.gov/'], ['FTC: report a scam', 'https://reportfraud.ftc.gov/'], ['FTC: identity recovery plan', 'https://www.identitytheft.gov/'], ...GUIDE_SOURCES.slice(0, 2)]
      .map(([label, href]) => h('p', {}, h('a', { href, rel: 'noreferrer noopener', target: '_blank' }, label))),
    note('Outside the US, use your local police and national fraud-reporting service. Do not wait for a report before calling the payment provider.')];
  if (!record) return mount('Get help', ...intro,
    h('ol', { class: 'rules' }, ...RESPONSE_STEPS.slice(1).map((s) => h('li', {}, h('strong', {}, s.title), h('p', {}, s.text)))),
    button('Start private notes on this device', () => save({ startedAt: Date.now(), done: {}, entries: [] }), 'primary', 'response-start'),
    note('Optional. Start after making the urgent calls. Nothing is uploaded.'), error, ...sources);
  const input = h('textarea', { rows: '4', maxlength: '1000', testid: 'response-note', 'aria-label': 'Add a timeline note' });
  const download = h('a', { class: 'btn', testid: 'response-export', download: 'p2pmfa-response-notes.txt' }, 'Save an unencrypted copy of my notes');
  const url = URL.createObjectURL(new Blob([responseText(record)], { type: 'text/plain;charset=utf-8' }));
  download.href = url;
  let armed = false;
  const clear = button('Delete these notes from this device', () => {
    if (!armed) { armed = true; clear.textContent = 'Tap again to delete these notes. This cannot be undone.'; return; }
    return save(null);
  }, 'quiet', 'response-delete');
  mount('My response notes', ...intro,
    h('h2', {}, 'My next steps'), note(`Started ${formatDate(record.startedAt)}. Marking a step done is your note; this app cannot check it.`),
    ...RESPONSE_STEPS.map((s) => h('section', {}, h('h3', {}, s.title), h('p', {}, s.text),
      record.done[s.id] ? note(`Marked done: ${formatDate(record.done[s.id])}`)
        : button('Mark done', () => save({ ...record, done: { ...record.done, [s.id]: Date.now() } }), '', `response-done-${s.id}`))),
    h('h2', {}, 'My timeline'),
    note('Do not include passwords, PINs, pair secrets or full account numbers. These notes are stored in this browser. Anyone who can use this app can read them.'),
    h('ul', { testid: 'response-timeline' }, ...record.entries.map((e) => h('li', {}, `${formatDate(e.at)}: ${e.text}`))),
    record.entries.length < 200 ? [input, button('Save this note', () => {
      const text = input.value.trim().slice(0, 1000);
      if (!text) return input.focus();
      return save({ ...record, entries: [...record.entries, { at: Date.now(), text }] });
    }, 'primary', 'response-save')] : note('These notes are full. Save a copy before starting a new set.'),
    error, h('div', { class: 'no-print' }, link('Save an encrypted copy of my notes', '#/evidence/export', '', 'response-encrypted'), download,
      button('Print my notes', () => window.print(), '', 'response-print'),
      note('A saved file or printout is outside this app’s protection. Deleting here does not delete those copies.'), clear),
    ...sources, link('Back to the start', '#/'));
  onLeave(() => URL.revokeObjectURL(url));
}
