import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromWords, suggest, toWords, WORDS } from './words.js';

const SPEC = readFileSync(new URL('../../../spec/wordlist.txt', import.meta.url));
const V = JSON.parse(readFileSync(new URL('../../../spec/test-vectors.json', import.meta.url), 'utf8'));

describe('word list', () => {
  it('matches spec/wordlist.txt and its published hash', () => {
    expect(createHash('sha256').update(SPEC).digest('hex')).toBe(V.wordlist_sha256);
    expect(WORDS.join('\n') + '\n').toBe(SPEC.toString('ascii'));
  });

  it('has 256 distinct lowercase words', () => {
    expect(WORDS).toHaveLength(256);
    expect(new Set(WORDS).size).toBe(256);
    for (const w of WORDS) expect(w).toMatch(/^[a-z]{3,7}$/);
  });

  it('round-trips bytes and the spec example', () => {
    expect(toWords(Uint8Array.from([0, 1, 127, 128, 254, 255]))).toEqual(V.words.words);
    expect(Array.from(fromWords(V.words.words.join('  ').toUpperCase()))).toEqual([0, 1, 127, 128, 254, 255]);
    expect(fromWords('apple notaword')).toBeNull();
  });

  it('suggests by prefix', () => {
    expect(suggest('cat')).toEqual(['cat']);
    expect(suggest('ca')).toContain('cabin');
    expect(suggest('')).toEqual([]);
  });
});
