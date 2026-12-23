/**
 * "Report a problem" (docs/problem-reports.md). A report leaves this device only when the person has
 * seen exactly what it holds and pressed Send. One made offline is kept here; when the person is
 * online they see it again and must agree again.
 */
import { ReportSendError, offerReport, openReportDialog, watchErrors } from '../vendor/subetha-reports/reports.js';
import { DISCLOSURES, FEATURES } from './disclosures.js';
import { failed, onUnexpected, reporter, step } from './problem-log.js';
import { sendSealedReport } from './providers/problem-reports.js';
import { PROBLEM_REPORTS } from './reports-config.js';
import { sharing } from './sharing.js';
import { recordSharing } from './store.js';
import { button, h } from './ui.js';

const KEPT_KEY = 'p2pmfa-kept-reports-v1', DEVICE_KEY = 'p2pmfa-report-device-v1';
const MOST_KEPT = 3, KEEP_DAYS = 30, DAY = 86400000, MOST_NOTE = 4000;
const READERS = 'the people who run this copy of P2PMFA';
const TOPIC = /^@[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/[A-Za-z0-9_-]{1,64}$/;
const COORDINATE = /^[A-Za-z0-9_-]{43}$/;
const REPORT_ID = /^R-[0-9A-Z]{12}$/;

const hasExactly = (value, keys) => value !== null && typeof value === 'object' && Object.keys(value).sort().join() === [...keys].sort().join();

/** The settings if every part is right and they are for this address; otherwise null, which is off. */
export function reportSettings(config, origin) {
  if (!hasExactly(config, ['origin', 'topic', 'key', 'days']) || config.origin !== origin) return null;
  const { topic, key, days } = config;
  if (typeof topic !== 'string' || !TOPIC.test(topic) || !Number.isInteger(days) || days < 1 || days > 90) return null;
  if (!hasExactly(key, ['kty', 'crv', 'x', 'y']) || key.kty !== 'EC' || key.crv !== 'P-256') return null;
  return [key.x, key.y].every((n) => typeof n === 'string' && COORDINATE.test(n)) ? { topic, key: { ...key }, days } : null;
}

/** Reports waiting on this device, oldest first. Anything unreadable or old is ignored. */
export function keptReports(storage = localStorage, now = Date.now()) {
  try {
    const rows = JSON.parse(storage.getItem(KEPT_KEY));
    return Array.isArray(rows) ? rows.filter((row) => REPORT_ID.test(row?.id) && typeof row.text === 'string' && row.at > now - KEEP_DAYS * DAY) : [];
  } catch { return []; }
}

function saveKept(rows) {
  try {
    if (rows.length) localStorage.setItem(KEPT_KEY, JSON.stringify(rows.slice(-MOST_KEPT)));
    else localStorage.removeItem(KEPT_KEY);
    return true;
  } catch { return false; }
}
const keep = ({ id, text }) => saveKept([...keptReports().filter((row) => row.id !== id), { id, text, at: Date.now() }]);
const forget = (id) => saveKept(keptReports().filter((row) => row.id !== id));

/** Adds the request to the sharing history before anything is sent, as every online feature does. */
async function journal() {
  const { panel, summary, sends } = DISCLOSURES.find((statement) => statement.feature === FEATURES.problemReports);
  const { revision } = sharing.state();
  const entry = { id: crypto.randomUUID(), at: Date.now(), feature: FEATURES.problemReports, mode: 'hosted', title: panel.label, summary, sends, result: 'requested' };
  await recordSharing(entry);
  // A stop or a wipe since then also ends this entry; do not write it back.
  return async (result) => { if (sharing.state().revision === revision) await recordSharing({ ...entry, result }).catch(() => {}); };
}

/** One request, which "Stop all app sharing" aborts. */
async function post(built) {
  const finish = await journal(), controller = new AbortController(), { revision } = sharing.state();
  const unsubscribe = sharing.subscribe((state) => { if (state.revision !== revision) controller.abort(); });
  reporter.configure({ fetch: sendSealedReport(controller.signal) });
  let result = 'unconfirmed';
  try {
    const sent = await reporter.send(built);
    result = 'completed';
    return sent;
  } finally {
    unsubscribe();
    await finish(result);
  }
}

const waits = (before) => new ReportSendError('kept', `${before} The report is kept on this device. When you are online, this app will show it to you again. It is sent only if you agree then.`);

async function send(built) {
  try {
    if (navigator.onLine === false) throw keep(built) ? waits('You are offline, so nothing was sent.')
      : new ReportSendError('offline', 'You are offline, so nothing was sent. Copy or save the report instead.');
    const sent = await post(built);
    forget(built.id);
    return sent;
  } catch (error) {
    if (error.code === 'unreachable' && keep(built)) throw waits('No answer came, so we cannot tell if it arrived.');
    // The same number, sealed again: an earlier try got through and only its answer was lost.
    if (error.code === 'conflict') { forget(built.id); throw new ReportSendError('conflict', 'This report had already arrived. It was not sent twice.'); }
    throw error;
  } finally { draw(); }
}

/** What the dialog uses of a reporter. */
const live = { get enabled() { return reporter.enabled; }, app: reporter.app, build: (note, id) => reporter.build(note, id), send };

/** A kept report as it was, plus anything the person adds now. */
export function keptReporter({ id, text }) {
  return { enabled: reporter.enabled, app: reporter.app, send, build(note = '') {
    if (!note.trim()) return { id, text, report: JSON.parse(text) };
    const report = JSON.parse(text), added = reporter.build(note).report.note;
    report.note = [report.note, added].filter(Boolean).join('\n').slice(0, MOST_NOTE);
    return { id, text: JSON.stringify(report, null, 1), report };
  } };
}

// Locked until the app knows whether device unlock is on.
let settings = null, locked = true, bar = null;
const dialog = () => ({ readers: READERS, days: settings.days });

/** Whether this copy has somewhere to send reports. */
export const reportsOn = () => settings !== null;

export function openReport() {
  if (!settings) return;
  step('opened the report dialog');
  void openReportDialog(live, dialog());
}

function waiting([first, ...more]) {
  const online = navigator.onLine !== false;
  return h('div', { class: 'card', testid: 'report-kept' },
    h('p', {}, `A problem report ${more.length ? `and ${more.length} more are` : 'is'} waiting on this device. Nothing has been confirmed as sent.`),
    online ? button('Read it and choose', () => void openReportDialog(keptReporter(first), dialog()), '', 'report-kept-open')
      : h('p', { class: 'note' }, 'You are offline. You can send it when you are online.'),
    button('Delete the waiting report', () => { forget(first.id); draw(); }, 'quiet', 'report-kept-delete'));
}

function draw() {
  if (!settings) return;
  if (!bar) {
    bar = h('div', { 'aria-live': 'polite' });
    document.body.append(h('footer', { class: 'reports no-print' }, bar, button('Report a problem', openReport, 'quiet', 'report-problem')));
  }
  const rows = locked ? [] : keptReports();
  bar.replaceChildren(...(rows.length ? [waiting(rows)] : []));
}

/** The person's own words can be in a report, so a locked app shows none. */
export function lockReports(isLocked) {
  locked = isLocked;
  if (locked) for (const el of document.querySelectorAll('[data-subetha-report="dialog"]')) el.shadowRoot?.querySelector('dialog')?.close();
  draw();
}

/** Deletes waiting reports and the random name this device uses for them. */
export function deleteReports() {
  for (const key of [KEPT_KEY, DEVICE_KEY]) {
    try { localStorage.removeItem(key); } catch { /* Nothing could have been kept. */ }
  }
  draw();
}

/** Names the exact build, from the offline cache's name (app/sw.js), so an error's places can be looked up. */
async function nameBuild(version) {
  const build = (await caches.keys()).map((name) => /^p2pmfa-app-([0-9a-f]{16})$/.exec(name)?.[1]).find(Boolean);
  if (build) reporter.configure({ version: `${version}:${build}` });
}

/** Starts recording, and shows the button if this copy has a topic for this address. */
export function startReports({ version, config = PROBLEM_REPORTS } = {}) {
  settings = reportSettings(config, location.origin);
  reporter.configure({ version, ...(settings ? { topic: settings.topic, key: settings.key } : {}), storage: {
    getItem: () => localStorage.getItem(DEVICE_KEY), setItem: (_name, value) => localStorage.setItem(DEVICE_KEY, value),
  } });
  nameBuild(version).catch(() => {});
  watchErrors({ error: (error) => failed('something nobody caught', error, { unexpected: true }) }, { offer: false });
  if (!settings) return;
  onUnexpected(() => { if (navigator.onLine !== false || !keptReports().length) offerReport(live, dialog()); });
  for (const name of ['online', 'offline']) window.addEventListener(name, () => { step(name); draw(); });
  draw();
}
