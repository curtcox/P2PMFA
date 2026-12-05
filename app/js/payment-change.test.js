import { describe, expect, it } from 'vitest';
import { cleanField, evaluatePaymentChange, MAX_FIELD, normalizeAnswers, paymentChangeRecord } from './payment-change.js';

const good = {
  kind: 'details', channel: 'email', requester: 'Acme Supplies', source: 'records',
  result: 'confirmed', spokeTo: 'Dana in accounts', numberUsed: 'Number on our 2025 contract',
};

describe('payment change check', () => {
  it('is ready only after a call back on a known number confirms the change', () => {
    const r = evaluatePaymentChange(good);
    expect(r).toMatchObject({ ready: true, missing: [], reasons: [] });
    expect(r.steps[0]).toMatch(/normal payment rules/);
    expect(r.steps.join(' ')).not.toMatch(/safe|fraud|scam/i);
  });

  it('lists unanswered questions and is never ready with them', () => {
    const r = evaluatePaymentChange({});
    expect(r.ready).toBe(false);
    expect(r.missing).toEqual(['What is being asked', 'How the request arrived', 'Where the call-back number came from']);
    expect(evaluatePaymentChange({ ...good, result: '' }).missing).toEqual(['What happened on the call back']);
  });

  it('refuses a call back on contact details from the request itself', () => {
    const r = evaluatePaymentChange({ ...good, source: 'request' });
    expect(r.ready).toBe(false);
    expect(r.reasons.map((x) => x.id)).toEqual(['request-number']);
    expect(r.steps[0]).toBe('Do not pay to the new details yet.');
  });

  it('handles no call back, a denial and nobody reached calmly', () => {
    expect(evaluatePaymentChange({ ...good, source: 'none', result: '' }).reasons.map((x) => x.id)).toEqual(['no-callback']);
    expect(evaluatePaymentChange({ ...good, result: 'denied' }).reasons.map((x) => x.id)).toEqual(['denied']);
    expect(evaluatePaymentChange({ ...good, result: 'unreached' }).reasons.map((x) => x.id)).toEqual(['unreached']);
    for (const result of ['denied', 'unreached']) {
      for (const reason of evaluatePaymentChange({ ...good, result }).reasons) expect(reason.text).not.toMatch(/fraudster|criminal|this is a (scam|fraud)/i);
    }
  });

  it('asks who was spoken to', () => {
    expect(evaluatePaymentChange({ ...good, spokeTo: '  ' }).reasons.map((x) => x.id)).toEqual(['who']);
  });

  it('needs an independent second person for large transfers and unusual payment methods', () => {
    expect(evaluatePaymentChange({ ...good, large: true }).reasons.map((x) => x.id)).toEqual(['second']);
    expect(evaluatePaymentChange({ ...good, large: true, secondName: 'Lee' }).reasons.map((x) => x.id)).toEqual(['second']);
    expect(evaluatePaymentChange({ ...good, large: true, secondName: 'Lee', secondChecked: true }).ready).toBe(true);
    expect(evaluatePaymentChange({ ...good, large: 'yes', secondChecked: 'yes' }).ready).toBe(true);
    expect(evaluatePaymentChange({ ...good, kind: 'method' }).reasons.map((x) => x.id)).toEqual(['method', 'second']);
    expect(evaluatePaymentChange({ ...good, kind: 'method', secondName: 'Lee', secondChecked: true }).reasons.map((x) => x.id)).toEqual(['method']);
  });

  it('treats every pressure sign as a reason to slow down, even after a confirmed call back', () => {
    const r = evaluatePaymentChange({ ...good, pressure: ['skip', 'secret', 'unknown', 'hurry', 'reply'] });
    expect(r.ready).toBe(false);
    expect(r.reasons.map((x) => x.id)).toEqual(['pressure-secret', 'pressure-hurry', 'pressure-skip', 'pressure-reply']);
    expect(r.reasons.find((x) => x.id === 'pressure-skip').text).toMatch(/however senior/);
  });

  it('ignores unknown choices and cleans free text', () => {
    const a = normalizeAnswers({ kind: 'toString', channel: '__proto__', source: 'x', result: 'constructor', requester: ' A\u0000\nB\u2028 C ', pressure: 'secret' });
    expect(a).toMatchObject({ kind: '', channel: '', source: '', result: '', requester: 'A B C', pressure: [] });
    expect(cleanField('x'.repeat(500))).toHaveLength(MAX_FIELD);
  });

  it('writes a plain record with every answer and the next step', () => {
    const text = paymentChangeRecord({ ...good, large: true, secondName: 'Lee', pressure: ['hurry'] }, Date.UTC(2026, 11, 5, 9));
    expect(text).toContain('Date: 2026-12-05T09:00:00.000Z');
    expect(text).toContain('From: Acme Supplies');
    expect(text).toContain('Call-back number came from: Our own records from before the request');
    expect(text).toContain('Second person: Lee (has not checked yet)');
    expect(text).toContain('Pressure signs: They said it must happen today or within the hour');
    expect(text).toContain('Next step: do not pay to the new details yet');
    expect(text).toContain('cannot check that a call happened');
    const done = paymentChangeRecord(good, 0);
    expect(done).toContain('Next step: checks done; follow normal payment rules');
    expect(done).toContain('Second person: not given');
    expect(paymentChangeRecord({}, 0)).toContain('Not answered: What is being asked');
  });
});
