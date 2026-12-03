/**
 * S7 / A9 offline red-flag checker and shared-text review.
 * Rules run only in this browser. Checked items and pasted text are never saved or sent.
 */
import { evaluateRedFlags, MAX_REVIEW_TEXT, RED_FLAG_CHECKLIST } from '../red-flags.js';
import { back, button, h, link, mount, note, onLeave } from '../ui.js';

export function redFlagsScreen() {
  const boxes = RED_FLAG_CHECKLIST.map((item) => {
    const input = h('input', { type: 'checkbox', value: item.id, testid: `flag-${item.id}` });
    return {
      id: item.id,
      input,
      row: h('label', { class: 'pair-link' }, input, ' ', item.label),
    };
  });

  const textarea = h('textarea', {
    rows: '5',
    maxlength: String(MAX_REVIEW_TEXT),
    testid: 'red-flags-text',
    placeholder: 'Optional: paste a message, email or what someone said on a call.',
    'aria-label': 'Paste a message or call notes to review on this device',
  });
  const output = h('div', { role: 'status', 'aria-live': 'polite', testid: 'red-flags-result' });

  const renderResult = () => {
    const checklist = boxes.filter((b) => b.input.checked).map((b) => b.id);
    const result = evaluateRedFlags({ checklist, text: textarea.value });
    if (result.level === 'pause') {
      output.replaceChildren(
        h('section', { class: 'sharing-feature' },
          h('h2', { testid: 'red-flags-verdict' }, 'Warning signs noticed — slow down'),
          h('p', { class: 'big' }, 'This does not prove anything by itself, but these are strong reasons to pause and check another way.'),
          h('ul', { class: 'rules', testid: 'red-flags-signals' }, ...result.signals.map((s) =>
            h('li', {}, h('strong', {}, s.title), ': ', s.explanation))),
          h('h3', {}, 'What to do next'),
          h('ol', { class: 'rules' }, ...result.steps.map((step) => h('li', {}, step))),
          h('div', { class: 'actions' },
            link('Slow down: start a 10-minute pause', '#/slow-down', 'primary', 'red-flags-slowdown'),
            link('I may have already paid or shared something: get help now', '#/response', '', 'red-flags-response'),
            link('Back to the start to check a paired person', '#/', 'quiet'))));
      return;
    }
    output.replaceChildren(
      h('section', { class: 'sharing-feature' },
        h('h2', { testid: 'red-flags-verdict' }, 'No common warning sign matched'),
        h('p', {}, 'Rules can miss real scams. If anyone is rushing you or asking for money, a code or a secret, still hang up and check on a number you already have.'),
        h('div', { class: 'actions' },
          link('Slow down: start a 10-minute pause', '#/slow-down', '', 'red-flags-slowdown'),
          link('Back to the start', '#/', 'quiet'))));
  };

  const clear = () => {
    for (const b of boxes) b.input.checked = false;
    textarea.value = '';
    output.replaceChildren();
  };

  const shown = mount('Check a suspicious message or call', back(),
    h('h1', {}, 'Check a suspicious message or call'),
    note('Everything here stays on this phone and clears when you leave. Nothing is saved or sent.'),
    h('h2', {}, 'What is happening? (check any that fit)'),
    ...boxes.map((b) => b.row),
    h('h2', {}, 'Optional: paste a message or notes'),
    h('label', {}, 'Message or call notes', textarea),
    note('Do not paste passwords, PINs or full account numbers. Rules run offline with no AI model.'),
    h('div', { class: 'actions' },
      button('Check for warning signs', renderResult, 'primary', 'red-flags-run'),
      button('Clear this screen', clear, 'quiet', 'red-flags-clear')),
    output);

  if (shown) onLeave(clear);
}
