import { describe, expect, it } from 'vitest';
import { meetingAdvice, meetingOrder, meetingSummary } from './meeting.js';

describe('meeting check', () => {
  it('lists work relations first, then everyone else by name', () => {
    const pairs = [
      { name: 'Zed', relation: 'work' }, { name: 'Ann' }, { name: 'Bank', relation: 'institution' },
      { name: 'Cy', relation: 'customer' }, { name: 'Abe', relation: 'work' }, { name: 'Mo', relation: 'advisor' },
    ];
    expect(meetingOrder(pairs).map((p) => p.name)).toEqual(['Abe', 'Zed', 'Bank', 'Mo', 'Cy', 'Ann']);
    expect(pairs[0].name).toBe('Zed');
  });

  it('is finished only when everyone has answered, and matched only when all matched', () => {
    expect(meetingSummary([])).toMatchObject({ finished: false, allMatched: false });
    const half = meetingSummary([{ name: 'Dana', result: 'verified' }, { name: 'Lee', result: null }]);
    expect(half).toMatchObject({ checked: ['Dana'], waiting: ['Lee'], problems: [], finished: false, allMatched: false });
    expect(meetingAdvice(half)).toEqual({ title: 'Not finished', lines: ['Still to check: Lee. Wait until everyone who is asking has answered.'] });
    const done = meetingSummary([{ name: 'Dana', result: 'verified' }, { name: 'Lee', result: 'verified' }]);
    expect(done).toMatchObject({ finished: true, allMatched: true });
    expect(meetingAdvice(done).title).toBe('Everyone you checked gave the right words');
    expect(meetingAdvice(done).lines.join(' ')).toMatch(/second person/);
  });

  it('says to act on nothing and call back when any check fails, even before the rest answer', () => {
    const s = meetingSummary([
      { name: 'Dana', result: 'failed' }, { name: 'Lee', result: 'unanswered' }, { name: 'Kim', result: null }, { name: 'Ola', result: 'verified' },
    ]);
    expect(s.problems).toEqual(['Dana', 'Lee']);
    const advice = meetingAdvice(s);
    expect(advice.title).toBe('Do not act on this meeting yet');
    const text = advice.lines.join(' ');
    expect(text).toContain('The check did not work for Dana and Lee.');
    expect(text).toContain('Call Dana and Lee on a number you already had');
    expect(text).not.toMatch(/fraud|scam|fake/i);
    expect(meetingAdvice(meetingSummary([{ name: 'A', result: 'failed' }, { name: 'B', result: 'failed' }, { name: 'C', result: 'failed' }])).lines[0]).toContain('A, B and C');
  });
});
