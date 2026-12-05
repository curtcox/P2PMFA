import { describe, expect, it } from 'vitest';
import { relationGuide, relationOf, RELATIONS } from './relations.js';

describe('pair relationship labels', () => {
  it('defaults old and unknown pairs to family or friend with no extra guidance', () => {
    for (const relation of [undefined, '', 'toString', '__proto__', 'boss']) {
      expect(relationOf({ name: 'Sam', relation })).toBe('personal');
      expect(relationGuide({ name: 'Sam', relation })).toBeNull();
    }
    expect(relationOf(null)).toBe('personal');
  });

  it('gives work pairs the call-back and two-person rule with a payment-change link', () => {
    const g = relationGuide({ name: 'Dana', relation: 'work' });
    expect(g.lines.join(' ')).toMatch(/call back on a number you already had/);
    expect(g.lines.join(' ')).toMatch(/however senior/);
    expect(g.action).toEqual({ label: 'Check a payment change', href: '#/payment-change' });
  });

  it('tells customers what a real banker never asks, and tells bankers to prove first', () => {
    const advisor = relationGuide({ name: 'Ms Ortiz', relation: 'advisor' }).lines.join(' ');
    expect(advisor).toMatch(/move money to keep it safe/);
    expect(advisor).toMatch(/special question/);
    expect(advisor).toContain('"Ms Ortiz"');
    const customer = relationGuide({ name: 'Pat', relation: 'customer' }).lines.join(' ');
    expect(customer).toMatch(/you prove first/);
  });

  it('tells customers of an institution that any real staff member can say the words', () => {
    const g = relationGuide({ name: 'Riverside Bank', relation: 'institution' });
    const text = g.lines.join(' ');
    expect(text).toMatch(/Anyone who really works at Riverside Bank/);
    expect(text).toMatch(/ask for their words before you talk about anything else/);
    expect(text).toMatch(/call the number on your card/);
    expect(text).not.toMatch(/fraud|scam/i);
  });

  it('has a short label for every non-personal relation', () => {
    for (const [id, r] of Object.entries(RELATIONS)) expect(Boolean(r.short)).toBe(id !== 'personal');
  });
});
