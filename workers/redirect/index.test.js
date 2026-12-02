import { describe, expect, it } from 'vitest';
import worker, { redirectFor } from './index.js';

describe('redirect worker', () => {
  it('keeps the path and query', () => {
    expect(redirectFor('https://www.p2pmfa.com/procedures/money-rule.html?x=1')).toBe('https://p2pmfa.org/procedures/money-rule.html?x=1');
  });
  it('answers 301', () => {
    const res = worker.fetch(new Request('https://p2pmfa.net/'));
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('https://p2pmfa.org/');
  });
});
