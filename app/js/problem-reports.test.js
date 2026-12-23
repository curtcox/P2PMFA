import { describe, expect, it, vi } from 'vitest';
import { describeError, failed, onUnexpected, reporter, screenOpened } from './problem-log.js';
import { keptReporter, keptReports, reportSettings } from './problem-reports.js';
import { PROBLEM_REPORTS } from './reports-config.js';
import { ROUTES, findRoute } from './routes.js';

const origin = 'https://app.example.org', n = 'A'.repeat(43);
const good = { origin, topic: '@example/app-reports', key: { kty: 'EC', crv: 'P-256', x: n, y: n }, days: 30 };
const PLANTED = 'Alice Planted verified Bob in circle Family';

describe('problem report settings', () => {
  it('are on only when every part is right and they are for this address', () => {
    expect(reportSettings(good, origin)).toEqual({ topic: good.topic, key: good.key, days: 30 });
    const { days: _days, ...noDays } = good;
    for (const bad of [null, undefined, 'x', [], {}, noDays, { ...good, relay: 'https://x.example' }, { ...good, topic: '' },
      { ...good, topic: 'public-topic' }, { ...good, topic: '@example/a b' }, { ...good, days: 0 }, { ...good, days: 91 }, { ...good, days: '30' },
      { ...good, key: null }, { ...good, key: { ...good.key, d: n } }, { ...good, key: { ...good.key, crv: 'P-384' } },
      { ...good, key: { ...good.key, x: 'short' } }]) expect(reportSettings(bad, origin), JSON.stringify(bad)).toBeNull();
    expect(reportSettings(good, 'https://fork.example.net')).toBeNull();
  });

  it('in this copy are absent or complete', () => {
    if (PROBLEM_REPORTS !== null) expect(reportSettings(PROBLEM_REPORTS, PROBLEM_REPORTS.origin)).not.toBeNull();
  });
});

describe('what is recorded', () => {
  it('leaves out an error’s message and keeps its kind and places', () => {
    const error = new TypeError(PLANTED);
    error.stack = `TypeError: ${PLANTED}\n    at check (https://app.example.org/js/checks.js:12:34)\nopen@https://app.example.org/sw.js:5:6`;
    expect(describeError(error)).toMatchObject({ name: 'TypeError', stack: 'at js/checks.js:12:34\nat sw.js:5:6' });
    error.name = PLANTED;
    expect(JSON.stringify([describeError(error), describeError(PLANTED), describeError(null)])).not.toMatch(/Alice|Bob|Family/);
  });

  it('names screens without an ID', () => {
    for (const { screen } of ROUTES) expect(screen).toMatch(/^\/(?:[a-z-]+\/?|:pair\/?)*$/);
    const id = '0123456789abcdef'.repeat(2);
    expect(findRoute(`#/p/${id}/vouch`).screen).toBe('/p/:pair/vouch');
    screenOpened(findRoute(`#/p/${id}/check`).screen);
    expect(reporter.build().text).not.toContain(id);
    expect(reporter.build().report.page).toBe('/p/:pair/');
  });

  it('offers a report after an unexpected failure, once, and not after an ordinary answer', () => {
    const offer = vi.fn();
    onUnexpected(offer);
    failed('test', new Error(PLANTED));
    failed('test', new DOMException(PLANTED, 'AbortError'), { unexpected: true });
    expect(offer).not.toHaveBeenCalled();
    const error = new TypeError(PLANTED);
    failed('test', error);
    failed('test again', error);
    expect(offer).toHaveBeenCalledTimes(1);
    failed('test', new Error(PLANTED), { unexpected: true, service: 'subetha' });
    expect(offer).toHaveBeenCalledTimes(2);
    expect(reporter.build().text).not.toMatch(/Alice|Bob|Family/);
    onUnexpected(() => {});
  });
});

describe('a waiting report', () => {
  const id = 'R-7K2M9QX4TB1C', text = JSON.stringify({ v: 1, id, note: 'It broke.' });
  const storage = (value) => ({ getItem: () => value });

  it('is read back only when it is whole and recent', () => {
    const row = { id, text, at: 1000 };
    expect(keptReports(storage(JSON.stringify([row, null, { id: 'x', text, at: 1000 }])), 2000)).toEqual([row]);
    expect(keptReports(storage(JSON.stringify([row])), 1000 + 31 * 86400000)).toEqual([]);
    for (const bad of [null, '{}', 'not json']) expect(keptReports(storage(bad))).toEqual([]);
  });

  it('is shown as it was, and keeps its number and first words when the person adds some', () => {
    const kept = keptReporter({ id, text });
    expect(kept.build()).toMatchObject({ id, text });
    const more = kept.build('My token=abcdef123456789 failed');
    expect(more.id).toBe(id);
    expect(more.report.note).toBe('It broke.\nMy token=[removed] failed');
    expect(JSON.parse(more.text)).toEqual(more.report);
  });
});
