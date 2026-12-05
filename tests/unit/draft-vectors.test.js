// Keeps the Internet-Draft write-up (spec/draft-p2pmfa-word-checks-00.md) in step with the
// authoritative vectors and word list. A changed derivation fails here until the draft follows.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toWords, WORDS } from '../../app/js/core/words.js';

const draft = readFileSync(new URL('../../spec/draft-p2pmfa-word-checks-00.md', import.meta.url), 'utf8');
const vectors = JSON.parse(readFileSync(new URL('../../spec/test-vectors.json', import.meta.url), 'utf8'));
const wordlist = readFileSync(new URL('../../spec/wordlist.txt', import.meta.url));

function draftValues() {
  const block = draft.split('<!-- vectors:begin -->')[1]?.split('<!-- vectors:end -->')[0];
  if (!block) throw new Error('vector block missing');
  const values = new Map();
  for (const line of block.split('\n')) {
    const match = /^(\S+)\s+=\s+(.+)$/.exec(line.trim());
    if (match) {
      expect(values.has(match[1]), `duplicate ${match[1]}`).toBe(false);
      values.set(match[1], match[2].trim());
    }
  }
  return values;
}

function expected() {
  const out = new Map();
  for (const [key, value] of Object.entries(vectors.pairing)) out.set(key, value);
  for (const epoch of vectors.epochs) {
    const e = epoch.epoch;
    out.set(`K${e}`, epoch.pair_secret);
    out.set(`confirm_${e}`, epoch.confirm_words.join(' '));
    if (e !== 0) continue;
    out.set('k_a2b_0', epoch.a2b_key);
    out.set('k_b2a_0', epoch.b2a_key);
    for (const code of epoch.codes) {
      out.set(`code_a2b_0_w${code.window}`, code.a2b.join(' '));
      out.set(`code_b2a_0_w${code.window}`, code.b2a.join(' '));
    }
    for (const r of epoch.responses) {
      out.set(`challenge_${r.challenge}`, r.challenge_words.join(' '));
      out.set(`response_a_${r.challenge}`, r.a_proves_to_b.join(' '));
      out.set(`response_b_${r.challenge}`, r.b_proves_to_a.join(' '));
    }
  }
  out.set('grid_secret', vectors.grid.secret);
  out.set('grid_id', vectors.grid.id);
  out.set('grid_C4', vectors.grid.cells.C4.join(' '));
  out.set(`words_${vectors.words.bytes}`, vectors.words.words.join(' '));
  return out;
}

describe('Internet-Draft write-up', () => {
  it('quotes only values that match spec/test-vectors.json', () => {
    const want = expected();
    const got = draftValues();
    expect(got.size).toBeGreaterThanOrEqual(30);
    for (const [key, value] of got) {
      expect(want.has(key), `unknown vector name ${key}`).toBe(true);
      expect(value, key).toBe(want.get(key));
    }
  });

  it('states the word list hash and kind bits that the code uses', () => {
    const hash = createHash('sha256').update(wordlist).digest('hex');
    expect(hash).toBe(vectors.wordlist_sha256);
    expect(draft).toContain(hash);
    expect(wordlist.toString('ascii').trim().split('\n')).toEqual([...WORDS]);
    for (const r of vectors.epochs[0].responses) {
      const kinds = ['money', 'secret', 'pickup', 'other'];
      expect(kinds[parseInt(r.challenge.slice(0, 2), 16) >> 6]).toBe(r.kind);
      expect(toWords(Buffer.from(r.challenge, 'hex'))).toEqual(r.challenge_words);
    }
  });

  it('uses every derivation label that protocol-v0.md defines', () => {
    const spec = readFileSync(new URL('../../spec/protocol-v0.md', import.meta.url), 'utf8');
    const labels = new Set(spec.match(/"p2pmfa-v0 [a-z0-9 ]+"/g));
    expect(labels.size).toBeGreaterThanOrEqual(10);
    for (const label of labels) expect(draft, label).toContain(label);
  });
});
