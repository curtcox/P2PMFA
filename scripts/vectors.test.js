import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REFERENCES } from './vectors.mjs';

describe('reference vectors', () => {
  it('lists every Python reference and every vectors file once', () => {
    expect(REFERENCES.map(([reference]) => reference).sort()).toEqual(readdirSync('spec/reference').filter((name) => name.endsWith('_ref.py')).sort());
    expect(REFERENCES.map(([, vectors]) => vectors).sort()).toEqual(readdirSync('spec').filter((name) => name.endsWith('-vectors.json')).sort());
  });
});
