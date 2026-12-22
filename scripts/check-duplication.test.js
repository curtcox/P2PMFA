import { describe, expect, it } from 'vitest';
import { compare, countPairs, tighten } from './check-duplication.mjs';

const copy = (a, b) => ({ firstFile: { name: a }, secondFile: { name: b } });

describe('duplication ratchet', () => {
  it('counts copies for each pair of files, in either order', () => {
    expect(countPairs({ duplicates: [copy('b', 'a'), copy('a', 'b'), copy('c', 'c')] })).toEqual({ 'a | b': 2, 'c | c': 1 });
  });

  it('refuses new copies even when others were removed, and only ever lowers the baseline', () => {
    const baseline = { 'a | b': 2, 'c | c': 1 };
    expect(compare({ 'a | b': 2, 'c | c': 1 }, baseline)).toEqual({ added: [], stale: [] });
    expect(compare({ 'a | b': 1, 'd | e': 1 }, baseline)).toEqual({ added: ['d | e'], stale: ['a | b', 'c | c'] });
    expect(tighten({ 'a | b': 1, 'd | e': 1 }, baseline)).toEqual({ 'a | b': 1 });
  });
});
