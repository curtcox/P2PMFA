import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { fromBase64Url, toBase64Url } from './core/bytes.js';
import { MAX_BUNDLE_BYTES, MAX_NOTE_BYTES, openEvidence, sealEvidence } from './evidence.js';

const { vectors } = JSON.parse(readFileSync(new URL('../../spec/evidence-vectors.json', import.meta.url), 'utf8'));

describe('response evidence v1', () => {
  it('opens the independent Python vectors', async () => {
    for (const v of vectors) expect(await openEvidence(JSON.stringify(v.bundle), JSON.stringify(v.keyFile))).toBe(v.text);
  });

  it('produces independent exports that Python can also decrypt', async () => {
    const text = 'A private note — 家族';
    const a = await sealEvidence(text);
    const b = await sealEvidence(text);
    expect(a.keyFile).not.toBe(b.keyFile);
    expect(JSON.parse(a.bundle).iv).not.toBe(JSON.parse(b.bundle).iv);
    expect(a.bundle).not.toContain(text);
    expect(await openEvidence(a.bundle, a.keyFile)).toBe(text);
    const script = 'import json,sys; sys.path.insert(0,"spec/reference"); from evidence_ref import open_evidence; a=json.load(sys.stdin); print(open_evidence(json.loads(a["bundle"]),json.loads(a["keyFile"])),end="")';
    expect(execFileSync('python3', ['-c', script], { input: JSON.stringify(a), encoding: 'utf8' })).toBe(text);
    await expect(openEvidence(a.bundle, b.keyFile)).rejects.toThrow();
  });

  it('rejects changes to every authenticated field and malformed envelopes', async () => {
    const { bundle, keyFile } = vectors[1];
    const changed = (field) => {
      const bytes = fromBase64Url(bundle[field]);
      bytes[bytes.length - 1] ^= 1;
      return toBase64Url(bytes);
    };
    for (const edit of [{ version: 2 }, { alg: 'none' }, { type: 'other' }, { iv: changed('iv') },
      { ciphertext: changed('ciphertext') }, { ciphertext: 'AA' }, { iv: bundle.iv + '=' },
      { iv: null }, { ciphertext: '' }, { extra: true }, { ciphertext: undefined }]) {
      await expect(openEvidence(JSON.stringify({ ...bundle, ...edit }), JSON.stringify(keyFile))).rejects.toThrow();
    }
    for (const edit of [{ key: 'AA' }, { key: keyFile.key + '=' }, { key: null }, { version: true }, { type: 'other' }, { extra: true }]) {
      await expect(openEvidence(JSON.stringify(bundle), JSON.stringify({ ...keyFile, ...edit }))).rejects.toThrow();
    }
    for (const invalid of ['null', '[]', '{', 'x'.repeat(MAX_BUNDLE_BYTES + 1)]) {
      await expect(openEvidence(invalid, JSON.stringify(keyFile))).rejects.toThrow();
    }
  });

  it('enforces the UTF-8 byte limit and accepts its boundary', async () => {
    await expect(sealEvidence('é'.repeat(MAX_NOTE_BYTES / 2 + 1))).rejects.toThrow();
    const text = 'a'.repeat(MAX_NOTE_BYTES);
    const sealed = await sealEvidence(text);
    expect(await openEvidence(sealed.bundle, sealed.keyFile)).toBe(text);
    const bundle = { ...vectors[0].bundle, ciphertext: toBase64Url(new Uint8Array(MAX_NOTE_BYTES + 17)) };
    await expect(openEvidence(JSON.stringify(bundle), JSON.stringify(vectors[0].keyFile))).rejects.toThrow();
  });
});
