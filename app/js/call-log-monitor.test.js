import { describe, expect, it } from 'vitest';
import {
  buildCronlyCheckInTemplate,
  buildCronlyReviewTemplate,
  buildResponseSummary,
  cleanLogName,
  MAX_BATCH_FILES,
  normalizeGuardedLineHost,
  reviewCallLogs,
} from './call-log-monitor.js';

describe('S9 call-log monitor', () => {
  it('scans multiple transcripts and escalates to respond when any file shows loss signs', () => {
    const batch = reviewCallLogs([
      { name: 'sunday.txt', text: 'Mom: Are we still on for Sunday dinner at 5?\nMe: Yes, see you then!' },
      { name: 'bank-call.txt', text: 'Caller: Do not tell anyone at the branch.\nYour side: I already wired the money to the safe account.' },
    ]);
    expect(batch.filesScanned).toBe(2);
    expect(batch.flaggedCount).toBe(1);
    expect(batch.level).toBe('respond');
    expect(batch.lossSignals.length).toBeGreaterThan(0);
    expect(batch.signals.length).toBeGreaterThan(0);
    expect(batch.reports[0].level).toBe('none');
    expect(batch.reports[1].level).toBe('respond');
  });

  it('caps batch size and builds a safe S5 summary without raw transcript text', () => {
    const many = Array.from({ length: MAX_BATCH_FILES + 3 }, (_, i) => ({
      name: `call-${i}.txt`,
      text: i === 0 ? 'Caller: Buy gift cards for bail and read me the numbers. Secret PIN 999888.' : 'Hello.',
    }));
    const batch = reviewCallLogs(many);
    expect(batch.filesScanned).toBe(MAX_BATCH_FILES);
    expect(batch.truncatedBatch).toBe(true);
    expect(batch.level).toBe('pause');

    const summary = buildResponseSummary(batch);
    expect(summary).toContain('call-0.txt');
    expect(summary).toContain('Gift cards');
    expect(summary).not.toContain('999888');
    expect(summary.length).toBeLessThanOrEqual(950);
    expect(buildResponseSummary(reviewCallLogs([{ name: 'ok.txt', text: 'See you Sunday.' }]))).toBe('');
  });

  it('cleans filenames and validates guarded-line hosts strictly', () => {
    expect(cleanLogName('C:\\Users\\pat\\call\u0007log.txt')).toBe('call log.txt');
    expect(normalizeGuardedLineHost('guard-1234.twil.io')).toBe('guard-1234.twil.io');
    expect(normalizeGuardedLineHost('https://guard-1234.twil.io/transcript-review')).toBe('guard-1234.twil.io');
    expect(normalizeGuardedLineHost('http://guard-1234.twil.io')).toBeNull();
    expect(normalizeGuardedLineHost('https://user:pass@guard-1234.twil.io')).toBeNull();
    expect(normalizeGuardedLineHost('https://guard-1234.twil.io/other')).toBeNull();
    expect(normalizeGuardedLineHost('localhost')).toBeNull();
  });

  it('builds valid Cronly review and check-in templates and rejects bad inputs', () => {
    const rev = buildCronlyReviewTemplate({ guardedLineHost: 'https://guard-1234.twil.io', schedule: '0 */6 * * *' });
    expect(rev.action.url).toBe('https://guard-1234.twil.io/transcript-review');
    expect(rev.action.follow_redirects).toBe(false);
    expect(rev.action.headers.Authorization).toBe('Bearer {{secret.GUARDED_LINE_EXPORT_TOKEN}}');
    expect(rev.job.cron).toBe('0 */6 * * *');
    expect(rev.job.budget.month).toBe(10000);

    expect(() => buildCronlyReviewTemplate({ guardedLineHost: 'not a host' })).toThrow(/guarded-line address/);
    expect(() => buildCronlyReviewTemplate({ guardedLineHost: 'guard-1234.twil.io', jobName: 'BAD NAME' })).toThrow(/job name/);

    const chk = buildCronlyCheckInTemplate({ jobName: 'dad-checkin', intervalDays: 3, topic: 'family.dad' });
    expect(chk.cron).toBe('0 16 */3 * *');
    expect(chk.action.url).toBe('https://subetha.us/');
    expect(chk.action.body).toContain('"topic":"family.dad"');
    expect(chk.action.body).toContain('"transports":["browser"]');
    expect(() => buildCronlyCheckInTemplate({ intervalDays: 0 })).toThrow(/1 to 30/);
    expect(() => buildCronlyCheckInTemplate({ topic: 'bad topic!' })).toThrow(/SubEtha topic/);
  });
});
