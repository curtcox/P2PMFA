import { describe, expect, it } from 'vitest';
import { cleanStaffName, currentStaff, officeLog, officeLogText, officeOf, officeQuestion, setStaff, STAFF_KEY } from './office.js';

const memory = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map };
};

describe('office device', () => {
  it('is off unless a cleaned office name is saved', () => {
    expect(officeOf(null)).toBeNull();
    expect(officeOf({ name: '   ' })).toBeNull();
    expect(officeOf({ name: 42 })).toBeNull();
    expect(officeOf({ name: '  Riverside\nBank  ' })).toEqual({ name: 'Riverside Bank' });
    expect(officeOf({ name: 'x'.repeat(100) }).name).toHaveLength(60);
  });

  it('keeps the staff name for this tab only and clears it on empty input', () => {
    const s = memory();
    expect(currentStaff(s)).toBe('');
    expect(setStaff('  Jo  Park ', s)).toBe('Jo Park');
    expect(s.map.get(STAFF_KEY)).toBe('Jo Park');
    expect(currentStaff(s)).toBe('Jo Park');
    setStaff(' ', s);
    expect(currentStaff(s)).toBe('');
    expect(cleanStaffName('a'.repeat(80))).toHaveLength(40);
    const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    expect(currentStaff(broken)).toBe('');
    expect(setStaff('Jo', broken)).toBe('');
  });

  it('asks the office whether anyone there made contact about this kind of request', () => {
    const office = { name: 'Riverside Bank' };
    expect(officeQuestion(office, 'Pat Lee', 'money')).toBe('Did someone at Riverside Bank contact Pat Lee about money today?');
    expect(officeQuestion(office, 'Pat Lee', 'secret')).toMatch(/a code or password/);
    expect(officeQuestion(office, 'Pat Lee', 'nonsense')).toMatch(/about anything today/);
  });

  it('lists who did what for which customer, newest first, labelling practice and missing staff', () => {
    const pairs = [{ id: 'p1', name: 'Pat Lee' }, { id: 'p2', name: 'Sam Roe' }];
    const history = [
      { pairId: 'p1', at: 1000, kind: 'shown', result: 'shown', staff: 'Jo Park' },
      { pairId: 'p2', at: 3000, kind: 'answer', result: 'declined', requestKind: 'money', staff: 'Ali' },
      { pairId: 'p1', at: 2000, kind: 'request', result: 'verified', requestKind: 'money', drill: true },
      { pairId: 'gone', at: 4000, kind: 'code', result: 'failed' },
      { pairId: 'gone', at: 5000, kind: 'code', result: 'failed', staff: 'Ali' },
    ];
    const rows = officeLog(pairs, history);
    expect(rows.map((r) => r.at)).toEqual([5000, 3000, 2000, 1000]);
    expect(rows[0]).toMatchObject({ customer: 'Deleted pair', staff: 'Ali', action: 'checked their words', result: 'words did not match' });
    expect(rows[1]).toMatchObject({ customer: 'Sam Roe', action: 'answered their special question (money)', result: 'we did not ask: no words read' });
    expect(rows[2]).toMatchObject({ staff: 'Not recorded', practice: true });
    expect(rows[3]).toMatchObject({ action: 'read our words to them', result: '' });

    const text = officeLogText({ name: 'Riverside Bank' }, rows, Date.UTC(2026, 11, 5, 12, 0));
    expect(text).toMatch(/^Office log for Riverside Bank\nSaved 2026-12-05 12:00 UTC\. 4 entries/);
    expect(text).toMatch(/not proof/);
    expect(text).toContain('| Pat Lee | Not recorded | PRACTICE asked them the special question (money): words matched');
    expect(text).toContain('| Pat Lee | Jo Park | read our words to them\n');
    expect(officeLogText(null, []).split('\n')[1]).toMatch(/0 entries/);
  });
});
