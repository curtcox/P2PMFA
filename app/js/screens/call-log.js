/**
 * S9 call-log monitor screen: review multiple saved call transcripts, voicemails or exported
 * chats offline, explicitly start S5 get-help notes with a clean summary when signs appear, and
 * generate reviewable Cronly templates for periodic checks. Sends nothing over the network.
 */
import {
  buildCronlyCheckInTemplate,
  buildCronlyReviewTemplate,
  buildResponseSummary,
  MAX_BATCH_BYTES,
  MAX_BATCH_FILES,
  MAX_FILE_BYTES,
  REVIEW_SCHEDULES,
  reviewCallLogs,
} from '../call-log-monitor.js';
import { getSetting, setSetting } from '../store.js';
import { back, button, go, h, link, mount, note, onLeave } from '../ui.js';

function copyJsonButton(getText, statusEl, testid) {
  return button('Copy settings JSON', async () => {
    const text = getText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      statusEl.textContent = 'Copied. Paste these into your own Cronly account.';
    } catch {
      statusEl.textContent = 'Select and copy the settings above.';
    }
  }, '', testid);
}

export function callLogScreen() {
  const fileInput = h('input', {
    type: 'file',
    multiple: true,
    accept: '.txt,.log,.csv,text/plain,text/csv',
    testid: 'call-log-files',
    'aria-label': 'Choose one or more saved call transcript or chat files',
  });
  const output = h('div', { role: 'status', 'aria-live': 'polite', testid: 'call-log-result' });
  let runToken = 0;

  const startRunbookWithSummary = async (summary) => {
    const existing = await getSetting('responseNotes');
    const entry = { at: Date.now(), text: summary };
    const next = existing && Array.isArray(existing.entries)
      ? { ...existing, entries: [...existing.entries.slice(-199), entry] }
      : { startedAt: Date.now(), done: {}, entries: [entry] };
    await setSetting('responseNotes', next);
    go('#/response');
  };

  const reviewFiles = async () => {
    const token = ++runToken;
    const chosen = Array.from(fileInput.files || []);
    if (!chosen.length) { output.replaceChildren(); return; }
    if (chosen.length > MAX_BATCH_FILES) {
      output.replaceChildren(h('p', { class: 'error', role: 'alert', testid: 'call-log-error' },
        `Choose at most ${MAX_BATCH_FILES} files at a time.`));
      return;
    }
    let totalBytes = 0;
    for (const file of chosen) {
      if (file.size > MAX_FILE_BYTES) {
        output.replaceChildren(h('p', { class: 'error', role: 'alert', testid: 'call-log-error' },
          `"${file.name}" is larger than 512 KB. Copy the part you want to check into a smaller text file.`));
        return;
      }
      totalBytes += file.size;
    }
    if (totalBytes > MAX_BATCH_BYTES) {
      output.replaceChildren(h('p', { class: 'error', role: 'alert', testid: 'call-log-error' },
        'Those files are too large together (maximum 2 MB at once). Check a few files at a time.'));
      return;
    }
    const entries = [];
    for (const file of chosen) {
      let text;
      try { text = await file.text(); } catch {
        if (token !== runToken) return;
        output.replaceChildren(h('p', { class: 'error', role: 'alert', testid: 'call-log-error' },
          `Could not read "${file.name}" on this device. Try a plain text (.txt) file.`));
        return;
      }
      if (token !== runToken) return;
      entries.push({ name: file.name, text });
    }
    const batch = reviewCallLogs(entries);
    const summaryText = `Checked ${batch.filesScanned} file${batch.filesScanned === 1 ? '' : 's'} (${batch.totalLines} line${batch.totalLines === 1 ? '' : 's'}) on this device.`;
    if (batch.level === 'none') {
      output.replaceChildren(h('section', { class: 'sharing-feature' },
        h('h2', { testid: 'call-log-verdict' }, 'No common warning sign matched in these logs'),
        note(summaryText),
        h('p', {}, batch.steps[0]),
        link('Slow down: start a 10-minute pause', '#/slow-down', '', 'call-log-slowdown')));
      return;
    }
    const isRespond = batch.level === 'respond';
    const allSignals = [...batch.lossSignals, ...batch.signals];
    const handoffSummary = buildResponseSummary(batch);
    const hasNotes = Boolean(await getSetting('responseNotes').catch(() => null));
    if (token !== runToken) return;
    const handoffError = h('p', { class: 'error', role: 'alert' });
    const handoffBtn = button(
      hasNotes ? 'Add this summary to my get-help notes' : 'Start get-help notes with this summary',
      async () => {
        try { await startRunbookWithSummary(handoffSummary); }
        catch { handoffError.textContent = 'Could not save to your notes. You can still open the get-help steps below.'; }
      },
      isRespond ? 'primary' : '',
      'call-log-start-response',
    );
    const perFile = batch.reports.map((r) => h('li', {},
      h('strong', {}, r.name), ': ',
      r.level === 'none'
        ? `no match (${r.linesScanned} lines)`
        : `${r.findings.length} flagged line${r.findings.length === 1 ? '' : 's'} (${r.level === 'respond' ? 'possible loss' : 'warning signs'})`,
      r.findings.length ? h('ul', { class: 'history' }, ...r.findings.map((f) =>
        h('li', {}, `Line ${f.lineNumber}: "${f.excerpt}" (${f.titles.join('; ')})`))) : null));

    output.replaceChildren(h('section', { class: 'sharing-feature' },
      h('h2', { testid: 'call-log-verdict' },
        isRespond ? 'Possible loss or warning signs noticed — act now' : 'Warning signs noticed in these logs — slow down'),
      note(summaryText),
      h('p', { class: 'big' }, isRespond
        ? 'Lines in these logs look like money, a code, or device access may already have been shared. Acting quickly helps.'
        : 'This does not prove fraud by itself, but these are strong reasons to pause and check another way.'),
      h('ul', { class: 'rules', testid: 'call-log-signals' }, ...allSignals.map((s) =>
        h('li', {}, h('strong', {}, s.title), ': ', s.explanation))),
      h('h3', {}, 'Files checked'),
      h('ul', { class: 'rules', testid: 'call-log-files-report' }, ...perFile),
      h('h3', {}, 'What to do next'),
      h('ol', { class: 'rules' }, ...batch.steps.map((step) => h('li', {}, step))),
      note('The button below copies only the file names and warning titles into your private get-help notes — never the raw transcript text.'),
      handoffError,
      h('div', { class: 'actions' },
        handoffBtn,
        link('Open get-help steps without saving', '#/response', '', 'call-log-response-plain'),
        link('Slow down: start a 10-minute pause', '#/slow-down', isRespond ? '' : 'primary', 'call-log-slowdown'))));
  };
  fileInput.addEventListener('change', reviewFiles);

  // Optional offline Cronly templates (guarded-line periodic review & family check-in).
  const glHost = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: 'guard-1234.twil.io', testid: 's9-gl-host' });
  const glSchedule = h('select', { testid: 's9-gl-schedule' }, ...REVIEW_SCHEDULES.map(([v, l]) => h('option', { value: v }, l)));
  const glErr = h('p', { class: 'error', role: 'alert', testid: 's9-gl-err' });
  const glOut = h('textarea', { rows: '10', readonly: true, class: 'code-text', testid: 's9-gl-json', 'aria-label': 'Cronly guarded-line review settings' });
  const glCopyStatus = h('p', { class: 'note', role: 'status' });
  const glBox = h('div', { hidden: true }, glOut, copyJsonButton(() => glOut.value, glCopyStatus, 's9-gl-copy'), glCopyStatus);

  const buildGlTemplate = () => {
    glErr.textContent = '';
    glCopyStatus.textContent = '';
    try {
      const tpl = buildCronlyReviewTemplate({ guardedLineHost: glHost.value, schedule: glSchedule.value });
      glOut.value = JSON.stringify({ action: tpl.action, job: tpl.job }, null, 2);
      glBox.hidden = false;
    } catch (e) {
      glBox.hidden = true;
      glOut.value = '';
      glErr.textContent = String(e.message || e);
    }
  };

  const ciDays = h('input', { type: 'number', min: '1', max: '30', value: '3', testid: 's9-ci-days' });
  const ciTopic = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: 'Optional private SubEtha topic', testid: 's9-ci-topic' });
  const ciErr = h('p', { class: 'error', role: 'alert', testid: 's9-ci-err' });
  const ciOut = h('textarea', { rows: '10', readonly: true, class: 'code-text', testid: 's9-ci-json', 'aria-label': 'Cronly check-in reminder settings' });
  const ciCopyStatus = h('p', { class: 'note', role: 'status' });
  const ciBox = h('div', { hidden: true }, ciOut, copyJsonButton(() => ciOut.value, ciCopyStatus, 's9-ci-copy'), ciCopyStatus);

  const buildCiTemplate = () => {
    ciErr.textContent = '';
    ciCopyStatus.textContent = '';
    try {
      const tpl = buildCronlyCheckInTemplate({ intervalDays: Number(ciDays.value), topic: ciTopic.value });
      ciOut.value = JSON.stringify({ action: tpl.action, job: tpl.job }, null, 2);
      ciBox.hidden = false;
    } catch (e) {
      ciBox.hidden = true;
      ciOut.value = '';
      ciErr.textContent = String(e.message || e);
    }
  };

  const clear = () => {
    runToken++;
    fileInput.value = '';
    output.replaceChildren();
    glHost.value = '';
    glOut.value = '';
    glErr.textContent = '';
    glCopyStatus.textContent = '';
    glBox.hidden = true;
    ciTopic.value = '';
    ciOut.value = '';
    ciErr.textContent = '';
    ciCopyStatus.textContent = '';
    ciBox.hidden = true;
  };

  const shown = mount('Call log monitor', back(),
    h('h1', {}, 'Review saved call logs and transcripts'),
    note('Everything here runs on this device and clears when you leave. Nothing is sent over the internet.'),
    h('p', {}, 'Choose one or more exported guarded-line transcripts, voicemail texts, or saved chat logs (.txt, .log, or .csv). The rules check each line for warning signs and signs that money or access may already have been shared.'),
    h('label', {}, 'Saved transcript or chat files (up to 10 at once)', fileInput),
    button('Clear this screen', clear, 'quiet', 'call-log-clear'),
    output,
    h('details', { class: 'sharing-details' },
      h('summary', {}, 'Optional: set up automatic checks on your own Cronly account'),
      note('This app sends nothing to Cronly or Twilio. These templates are made on this device for you to review and paste into your own Cronly account.'),
      h('h2', {}, '1. Periodic guarded-line transcript check'),
      h('p', {}, 'Has your own Cronly account ask your guarded line\'s /transcript-review endpoint to check recent calls with the same rules. The endpoint returns only warning counts and titles — never the call words.'),
      h('label', {}, 'Your guarded-line address', glHost),
      h('label', {}, 'How often to check', glSchedule),
      button('Make guarded-line review settings', buildGlTemplate, '', 's9-gl-build'),
      glErr,
      glBox,
      h('h2', {}, '2. Periodic family check-in or practice drill'),
      h('p', {}, 'Reminds a trusted person on a regular schedule (for example, every 3 days or once a month) so a missed check-in is noticed early.'),
      h('label', {}, 'Check-in every (days, 1 to 30)', ciDays),
      h('label', {}, 'Private SubEtha topic (optional)', ciTopic),
      button('Make check-in reminder settings', buildCiTemplate, '', 's9-ci-build'),
      ciErr,
      ciBox),
    h('div', { class: 'actions' },
      link('Guarded line setup', '#/guarded-line', 'quiet'),
      link('Check a single message or call', '#/red-flags', 'quiet'),
      link('Back to the start', '#/', 'quiet')));

  if (shown) onLeave(clear);
}
