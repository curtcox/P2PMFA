/**
 * S7 / A9 offline red-flag checker, shared-text review, and S9 local transcript/chat-log review.
 * Rules run only in this browser. Checked items, pasted text and chosen files are never saved or sent.
 */
import {
  evaluateRedFlags,
  evaluateTranscript,
  MAX_REVIEW_TEXT,
  MAX_TRANSCRIPT_BYTES,
  RED_FLAG_CHECKLIST,
} from '../red-flags.js';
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
  const fileInput = h('input', {
    type: 'file',
    accept: '.txt,.log,.csv,text/plain,text/csv',
    testid: 'red-flags-file',
    'aria-label': 'Choose a local transcript or exported chat file',
  });
  const output = h('div', { role: 'status', 'aria-live': 'polite', testid: 'red-flags-result' });
  const logOutput = h('div', { role: 'status', 'aria-live': 'polite', testid: 'red-flags-log-result' });
  let fileRunToken = 0;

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

  const reviewFile = async () => {
    const token = ++fileRunToken;
    const file = fileInput.files?.[0];
    if (!file) {
      logOutput.replaceChildren();
      return;
    }
    if (file.size > MAX_TRANSCRIPT_BYTES * 2) {
      logOutput.replaceChildren(h('p', { class: 'error', role: 'alert', testid: 'red-flags-log-error' },
        'That file is too large for this offline check (maximum 512 KB). Copy just the suspicious part into a smaller text file.'));
      return;
    }
    let text;
    try {
      text = await file.text();
    } catch {
      if (token !== fileRunToken) return;
      logOutput.replaceChildren(h('p', { class: 'error', role: 'alert', testid: 'red-flags-log-error' },
        'Could not read that file on this device. Try a plain text (.txt) transcript or exported chat.'));
      return;
    }
    if (token !== fileRunToken) return;
    const report = evaluateTranscript(text);
    const summaryNote = `Checked ${report.linesScanned} line${report.linesScanned === 1 ? '' : 's'} on this device.${report.truncated ? ' Only the first part of a long file was checked.' : ''}`;
    if (report.level === 'none') {
      logOutput.replaceChildren(
        h('section', { class: 'sharing-feature' },
          h('h2', { testid: 'red-flags-log-verdict' }, 'No common warning sign matched in this log'),
          note(summaryNote),
          h('p', {}, report.steps[0])));
      return;
    }
    const isRespond = report.level === 'respond';
    const allSignals = [...report.lossSignals, ...report.signals];
    logOutput.replaceChildren(
      h('section', { class: 'sharing-feature' },
        h('h2', { testid: 'red-flags-log-verdict' },
          isRespond ? 'Possible loss or warning signs noticed — act now' : 'Warning signs noticed in this log — slow down'),
        note(summaryNote),
        h('p', { class: 'big' }, isRespond
          ? 'Lines in this log look like money, a code, or device access may already have been shared. Acting quickly helps.'
          : 'This does not prove fraud by itself, but these are strong reasons to pause and check another way.'),
        h('ul', { class: 'rules', testid: 'red-flags-log-signals' }, ...allSignals.map((s) =>
          h('li', {}, h('strong', {}, s.title), ': ', s.explanation))),
        h('h3', {}, `Flagged lines (${report.findings.length})`),
        h('ul', { class: 'history', testid: 'red-flags-log-findings' }, ...report.findings.map((f) =>
          h('li', {}, `Line ${f.lineNumber}: "${f.excerpt}" (${f.titles.join('; ')})`))),
        h('h3', {}, 'What to do next'),
        h('ol', { class: 'rules' }, ...report.steps.map((step) => h('li', {}, step))),
        h('div', { class: 'actions' },
          link('I may have already paid or shared something: get help now', '#/response', isRespond ? 'primary' : '', 'red-flags-log-response'),
          link('Slow down: start a 10-minute pause', '#/slow-down', isRespond ? '' : 'primary', 'red-flags-log-slowdown'))));
  };
  fileInput.addEventListener('change', reviewFile);

  const clear = () => {
    fileRunToken++;
    for (const b of boxes) b.input.checked = false;
    textarea.value = '';
    fileInput.value = '';
    output.replaceChildren();
    logOutput.replaceChildren();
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
    output,
    h('h2', {}, 'Review a call transcript, voicemail text, or exported chat'),
    h('p', {}, 'Choose a plain text (.txt, .log, or .csv) transcript or exported chat from this device to scan for warning signs or signs of a payment that needs urgent help.'),
    h('label', {}, 'Saved transcript or chat file (stays on this device)', fileInput),
    logOutput,
    link('Review multiple call logs or set up Cronly checks', '#/call-log', 'quiet', 'red-flags-call-log'));

  if (shown) onLeave(clear);
}
