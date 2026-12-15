/**
 * S12 / P12 payment-change check for a small office. Answers stay in this screen's memory,
 * clear on leave, and are never saved or sent. A copy is made only when the person asks.
 */
import { SERVICES } from '../services.js';
import {
  CALLBACK_RESULTS,
  CALLBACK_SOURCES,
  CHANGE_KINDS,
  CHANNELS,
  evaluatePaymentChange,
  MAX_FIELD,
  paymentChangeRecord,
  PRESSURE_SIGNS,
} from '../payment-change.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';

function choices(name, legend, table) {
  const inputs = Object.entries(table).map(([value, label]) => {
    const input = h('input', { type: 'radio', name, value, testid: `pc-${name}-${value}` });
    return { input, row: h('label', { class: 'pair-link' }, input, ' ', label) };
  });
  return {
    el: h('fieldset', {}, h('legend', {}, legend), ...inputs.map((x) => x.row)),
    read: () => inputs.find((x) => x.input.checked)?.input.value || '',
    clear: () => inputs.forEach((x) => { x.input.checked = false; }),
  };
}

const textField = (label, testid, hint) => {
  const input = h('input', { type: 'text', maxlength: String(MAX_FIELD), autocomplete: 'off', testid });
  return { input, el: h('label', {}, label, input, hint && h('small', { class: 'note' }, hint)) };
};

const tick = (label, testid) => {
  const input = h('input', { type: 'checkbox', testid });
  return { input, el: h('label', { class: 'pair-link' }, input, ' ', label) };
};

export function paymentChangeScreen() {
  const kind = choices('kind', 'What is being asked?', CHANGE_KINDS);
  const channel = choices('channel', 'How did the request arrive?', CHANNELS);
  const requester = textField('Who is asking? (company or person)', 'pc-requester');
  const source = choices('source', 'Where did the number you called back come from?', CALLBACK_SOURCES);
  const result = choices('result', 'What happened on the call back?', CALLBACK_RESULTS);
  const spokeTo = textField('Who did you speak to?', 'pc-spoke-to');
  const numberUsed = textField('Which number did you call?', 'pc-number', 'For example "number on our 2025 contract". Do not type bank account numbers or passwords.');
  const large = tick('This is a large transfer, above our two-person limit', 'pc-large');
  const secondName = textField('Second person’s name', 'pc-second-name');
  const secondChecked = tick('The second person looked at the original invoice and the call-back note themselves', 'pc-second-checked');
  const pressure = PRESSURE_SIGNS.map((s) => ({ id: s.id, ...tick(s.label, `pc-pressure-${s.id}`) }));
  const output = h('div', { role: 'status', 'aria-live': 'polite', testid: 'pc-result' });
  let url = null;
  const revoke = () => { if (url) URL.revokeObjectURL(url); url = null; };
  onLeave(revoke);

  const answers = () => ({
    kind: kind.read(), channel: channel.read(), requester: requester.input.value,
    source: source.read(), result: result.read(), spokeTo: spokeTo.input.value, numberUsed: numberUsed.input.value,
    large: large.input.checked, secondName: secondName.input.value, secondChecked: secondChecked.input.checked,
    pressure: pressure.filter((p) => p.input.checked).map((p) => p.id),
  });

  const run = () => {
    revoke();
    const a = answers();
    const r = evaluatePaymentChange(a);
    url = URL.createObjectURL(new Blob([paymentChangeRecord(a)], { type: 'text/plain;charset=utf-8' }));
    const copy = h('div', { class: 'actions no-print' },
      h('a', { class: 'btn', href: url, download: 'payment-change-check.txt', testid: 'pc-download' }, 'Save a copy of this record'),
      button('Print this record', () => window.print(), '', 'pc-print'),
      note('A saved file or printout is outside this app. Keep it with the payment record.'));
    output.replaceChildren(h('section', { class: 'sharing-feature' },
      r.ready
        ? [h('h2', { testid: 'pc-verdict' }, 'Checks done'),
          h('p', {}, 'You called back on a number you already had and the change was confirmed. This app cannot check that, so keep your note with the payment.')]
        : [h('h2', { testid: 'pc-verdict' }, 'Do not pay to the new details yet'),
          h('p', { class: 'big' }, 'Slow down. A real request can wait for your checks.')],
      r.missing.length > 0 && [h('h3', {}, 'Still to answer'), h('ul', { testid: 'pc-missing' }, ...r.missing.map((m) => h('li', {}, m)))],
      r.reasons.length > 0 && h('ul', { class: 'rules', testid: 'pc-reasons' }, ...r.reasons.map((x) => h('li', { 'data-reason': x.id }, x.text))),
      h('h3', {}, 'Next'),
      h('ol', { class: 'rules', testid: 'pc-steps' }, ...r.steps.map((s) => h('li', {}, s))),
      copy,
      !r.ready && h('div', { class: 'actions' },
        link('Money already went: get help now', '#/response', '', 'pc-response'),
        link('Check the request text for warning signs', '#/red-flags', 'quiet', 'pc-red-flags'))));
    output.querySelector('h2').tabIndex = -1;
    output.querySelector('h2').focus();
  };

  const clearAll = () => {
    revoke();
    [kind, channel, source, result].forEach((c) => c.clear());
    [requester, spokeTo, numberUsed, secondName].forEach((f) => { f.input.value = ''; });
    [large, secondChecked, ...pressure].forEach((t) => { t.input.checked = false; });
    output.replaceChildren();
  };

  mount('Payment change check', back(),
    h('h1', { testid: 'pc-title' }, 'Payment change check'),
    h('p', { class: 'big' }, 'For work: new bank details, a new payee, or a large transfer.'),
    h('ol', { class: 'rules' },
      h('li', {}, 'Call back on a number you already had. Never use contact details from the request.'),
      h('li', {}, 'Large transfer? Two people: one sets it up, one checks and approves.'),
      h('li', {}, 'Nobody, however senior, asks you to skip this.')),
    note('Your answers stay on this screen only. Nothing is saved or sent. They clear when you leave.'),
    h('h2', {}, 'The request'), kind.el, channel.el, requester.el,
    h('h2', {}, 'The call back'), source.el, result.el, spokeTo.el, numberUsed.el,
    h('h2', {}, 'Second person'), large.el, secondName.el, secondChecked.el,
    h('h2', {}, 'Anything like this?'), ...pressure.map((p) => p.el),
    h('div', { class: 'actions' },
      button('See the next step', run, 'primary', 'pc-run'),
      button('Clear', clearAll, 'quiet', 'pc-clear')),
    output,
    note('This is a checklist for your own procedure. It cannot stop, approve or check a payment. Your bank’s dual approval and payment delays are stronger.'),
    link('Read the full office rules (opens the website)', `${SERVICES.site}/procedures/at-work.html`, 'quiet'));
}
