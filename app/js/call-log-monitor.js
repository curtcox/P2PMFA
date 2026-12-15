/**
 * S9 call-log monitor: offline multi-file transcript/chat-log review, explicit S5 runbook
 * handoff summary (without raw transcript quotes), and offline Cronly job templates for
 * periodic guarded-line review and family check-in reminders. No network calls.
 */
import { evaluateTranscript, MAX_TRANSCRIPT_BYTES } from './red-flags.js';
import { SERVICES, audience } from './services.js';

export const MAX_BATCH_FILES = 10;
export const MAX_FILE_BYTES = MAX_TRANSCRIPT_BYTES * 2;
export const MAX_BATCH_BYTES = 2 * 1024 * 1024;
const JOB_NAME = /^[a-z0-9-]{1,64}$/;
const HOSTNAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const SUBETHA_TOPIC = /^[A-Za-z0-9._-]{1,128}$/;

export const REVIEW_SCHEDULES = Object.freeze([
  ['0 20 * * *', 'Once a day (8:00 PM UTC)'],
  ['0 */6 * * *', 'Every 6 hours'],
  ['0 9 * * *', 'Once a day (9:00 AM UTC)'],
]);

/** Cleans a filename for safe plain-text display (no control chars or paths). */
export function cleanLogName(name, fallback = 'call-log.txt') {
  const base = String(name ?? '').split(/[/\\]/).pop() || '';
  // eslint-disable-next-line no-control-regex -- strips control chars from user file names.
  const cleaned = base.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return cleaned || fallback;
}

/**
 * Reviews up to MAX_BATCH_FILES local transcripts/chats in memory.
 * @param {{name?: string, text?: string}[]} entries
 */
export function reviewCallLogs(entries = []) {
  const list = Array.isArray(entries) ? entries.slice(0, MAX_BATCH_FILES) : [];
  const truncatedBatch = Array.isArray(entries) && entries.length > MAX_BATCH_FILES;
  const reports = [];
  const lossSignals = [];
  const lossSeen = new Set();
  const signals = [];
  const signalSeen = new Set();
  let totalLines = 0;

  for (let i = 0; i < list.length; i++) {
    const item = list[i] || {};
    const name = cleanLogName(item.name, `log-${i + 1}.txt`);
    const report = evaluateTranscript(typeof item.text === 'string' ? item.text : '');
    totalLines += report.linesScanned;
    for (const s of report.lossSignals) {
      if (!lossSeen.has(s.id)) { lossSeen.add(s.id); lossSignals.push(s); }
    }
    for (const s of report.signals) {
      if (!signalSeen.has(s.id)) { signalSeen.add(s.id); signals.push(s); }
    }
    reports.push(Object.freeze({
      name,
      level: report.level,
      linesScanned: report.linesScanned,
      truncated: report.truncated,
      lossSignals: report.lossSignals,
      signals: report.signals,
      findings: report.findings,
    }));
  }

  const flaggedFiles = reports.filter((r) => r.level !== 'none');
  const level = lossSignals.length ? 'respond' : (signals.length ? 'pause' : 'none');

  const steps = [];
  const seenSteps = new Set();
  const pushStep = (s) => { if (!seenSteps.has(s)) { seenSteps.add(s); steps.push(s); } };
  if (level === 'respond') {
    pushStep('Act now, even if you are not sure: open the get-help steps and call whoever handled the payment on the number on your card.');
    for (const s of lossSignals) pushStep(s.nextStep);
    for (const s of signals) pushStep(s.nextStep);
  } else if (level === 'pause') {
    pushStep('Slow down. Do not send money, codes, or passwords based on these calls or messages.');
    for (const s of signals) pushStep(s.nextStep);
    pushStep('If you already paid or shared a code, open the get-help steps right away.');
  } else {
    pushStep('Rules can miss real scams. If any call or message asked for money, a code, or secrecy, still call back on a number you already have.');
  }

  return Object.freeze({
    level,
    filesScanned: reports.length,
    truncatedBatch,
    totalLines,
    flaggedCount: flaggedFiles.length,
    lossSignals: Object.freeze(lossSignals),
    signals: Object.freeze(signals),
    steps: Object.freeze(steps),
    reports: Object.freeze(reports),
  });
}

/**
 * Formats a concise, bounded plain-text note for S5 response notes.
 * Deliberately omits raw transcript excerpts so passwords, PINs or account numbers are never copied.
 */
export function buildResponseSummary(batch) {
  if (!batch || batch.level === 'none') return '';
  const flagged = batch.reports.filter((r) => r.level !== 'none');
  const titles = [...batch.lossSignals, ...batch.signals].map((s) => s.title);
  const filePart = flagged.map((r) => `${r.name} (${r.findings.length} flagged line${r.findings.length === 1 ? '' : 's'})`).join(', ');
  const header = batch.level === 'respond'
    ? 'Call-log review noticed possible payment or access loss.'
    : 'Call-log review noticed warning signs.';
  const parts = [header, `Files: ${filePart}.`, `Signs: ${titles.join('; ')}.`];
  return parts.join(' ').slice(0, 950);
}

/** Normalizes a Twilio Functions / guarded-line host (accepts bare hostname or https:// URL). */
export function normalizeGuardedLineHost(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  let host = value;
  if (/^https:\/\//i.test(value)) {
    let parsed;
    try { parsed = new URL(value); } catch { return null; }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) return null;
    if (parsed.pathname && parsed.pathname !== '/' && parsed.pathname !== '/transcript-review') return null;
    host = parsed.hostname;
  } else if (/[/:?#@\s]/.test(value)) {
    return null;
  }
  return HOSTNAME.test(host) ? host.toLowerCase() : null;
}

/**
 * Builds reviewable Cronly action + job JSON for periodic guarded-line transcript review (S9).
 * The user copies this into their own Cronly account; this app sends nothing.
 */
export function buildCronlyReviewTemplate({ guardedLineHost, jobName = 'p2pmfa-call-log-review', schedule = '0 20 * * *' } = {}) {
  const host = normalizeGuardedLineHost(guardedLineHost);
  if (!host) throw new Error('Enter your guarded-line address, like guard-1234.twil.io.');
  const name = String(jobName || '').trim();
  if (!JOB_NAME.test(name)) throw new Error('Use a Cronly job name with lowercase letters, numbers and hyphens.');
  if (!REVIEW_SCHEDULES.some(([cron]) => cron === schedule)) throw new Error('Choose one of the review schedules.');
  return Object.freeze({
    jobName: name,
    endpoint: `https://${host}/transcript-review`,
    action: {
      type: 'http',
      method: 'POST',
      url: `https://${host}/transcript-review`,
      headers: {
        Authorization: 'Bearer {{secret.GUARDED_LINE_EXPORT_TOKEN}}',
        'Content-Type': 'application/json',
      },
      body: '{}',
      timeout_seconds: 15,
      follow_redirects: false,
      success_status: [[200, 200]],
    },
    job: {
      action: name,
      cron: schedule,
      timezone: 'UTC',
      overlap: 'skip',
      missed: 'skip',
      retries: 0,
      enabled: true,
      budget: { month: 10000 },
    },
  });
}

/**
 * Builds reviewable Cronly action + job JSON for periodic family check-in / drill reminders (P7).
 */
export function buildCronlyCheckInTemplate({ jobName = 'p2pmfa-checkin', intervalDays = 3, topic = '' } = {}) {
  const name = String(jobName || '').trim();
  if (!JOB_NAME.test(name)) throw new Error('Use a Cronly job name with lowercase letters, numbers and hyphens.');
  const days = Number(intervalDays);
  if (!Number.isInteger(days) || days < 1 || days > 30) throw new Error('Choose a check-in interval from 1 to 30 days.');
  const cleanTopic = String(topic || '').trim();
  if (cleanTopic && !SUBETHA_TOPIC.test(cleanTopic)) throw new Error('SubEtha topic name can only use letters, numbers, dots, underscores and hyphens.');
  const cron = days === 1 ? '0 16 * * *' : days === 7 ? '0 16 * * 0' : days === 30 ? '0 16 1 * *' : `0 16 */${days} * *`;
  return Object.freeze({
    jobName: name,
    cron,
    action: {
      type: 'http',
      method: 'POST',
      url: `${SERVICES.subetha}/`,
      headers: {
        Authorization: `{{dba.${audience('subetha')}}}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        topic: cleanTopic || '<your-private-topic>',
        payload: { kind: 'p2pmfa-checkin-reminder', intervalDays: days },
        transports: ['browser'],
      }),
      timeout_seconds: 10,
      follow_redirects: false,
      success_status: [[200, 200]],
    },
    job: {
      action: name,
      cron,
      timezone: 'UTC',
      overlap: 'skip',
      missed: 'skip',
      retries: 0,
      enabled: true,
      budget: { month: 10000 },
    },
  });
}
