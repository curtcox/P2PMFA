import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { fromBase64Url, fromHex, toBase64Url, utf8 } from './bytes.js';
import { importSecret, newPairingKeys, finishPairing, ratchet } from './protocol.js';
import { receiveCircleAlert, sealCircleAlert } from './circle-alert.js';

const { vectors } = JSON.parse(readFileSync(new URL('../../../spec/circle-alert-vectors.json', import.meta.url), 'utf8'));
const v = vectors[0];
const context = vector => ({ ...vector.context, pairId: fromBase64Url(vector.context.pairId) });
const options = (time = v.event.created) => ({ now: () => time, claim: vi.fn(async () => true) });
const receive = async (envelope = v.envelope, ctx = context(v), opts = options(), secret = v.secret) =>
  receiveCircleAlert(await importSecret(fromHex(secret)), ctx, JSON.stringify(envelope), opts);

describe('circle alert v1', () => {
  it('opens the independent vectors and matches their derived keys and fixed sizes', async () => {
    for (const vector of vectors) {
      const opts = options(vector.event.created);
      expect(await receive(vector.envelope, context(vector), opts, vector.secret)).toEqual(vector.event);
      expect(opts.claim).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`:${vector.event.id}`), vector.event.expires);
      expect(fromBase64Url(vector.envelope.ciphertext)).toHaveLength(272);
    }
  });

  it('seals the Python fixture byte for byte using only fixture randomness', async () => {
    for (const vector of vectors) {
      const values = [fromBase64Url(vector.envelope.salt), fromBase64Url(vector.envelope.iv), fromBase64Url(vector.event.id)];
      const random = vi.spyOn(crypto, 'getRandomValues').mockImplementation(buffer => { buffer.set(values.shift()); return buffer; });
      try {
        expect(JSON.parse(await sealCircleAlert(await importSecret(fromHex(vector.secret)), context(vector), vector.event))).toEqual(vector.envelope);
        expect(values).toHaveLength(0);
      } finally { random.mockRestore(); }
    }
  });

  it('freshly paired devices exchange randomized envelopes also opened by Python', async () => {
    const a = await newPairingKeys(), b = await newPairingKeys();
    const common = { pubA: a.pub, nonceA: a.nonce, pubB: b.pub, nonceB: b.nonce };
    const sender = await finishPairing({ role: 'a', privateKey: a.privateKey, ...common });
    const recipient = await finishPairing({ role: 'b', privateKey: b.privateKey, ...common });
    const ctx = { pairId: sender.pairId, epoch: 0, direction: 'a2b' };
    const one = await sealCircleAlert(sender.secret, ctx, v.event);
    const two = await sealCircleAlert(sender.secret, ctx, v.event);
    expect(one).not.toBe(two);
    const opened = await receiveCircleAlert(recipient.secret, ctx, one, options());
    expect(opened).toEqual({ ...v.event, id: expect.any(String) });
    await expect(receiveCircleAlert(await ratchet(recipient.secret), ctx, one, options())).rejects.toThrow();
    const fixture = await sealCircleAlert(await importSecret(fromHex(v.secret)), context(v), v.event);
    const script = 'import json,sys; sys.path.insert(0,"spec/reference"); from circle_alert_ref import open_alert; a=json.load(sys.stdin); print(json.dumps(open_alert(bytes.fromhex(a["secret"]),a["context"],a["envelope"],a["now"])))';
    const python = execFileSync('python3', ['-c', script], { input: JSON.stringify({ secret: v.secret, context: v.context, envelope: fixture, now: v.event.created }), encoding: 'utf8' });
    expect(JSON.parse(python)).toEqual(await receive(JSON.parse(fixture)));
  });

  it('rejects wrong pair, direction, epoch and key before touching replay storage', async () => {
    const opts = options();
    for (const ctx of [{ ...context(v), direction: 'b2a' }, { ...context(v), epoch: 1 },
      { ...context(v), pairId: new Uint8Array(16).fill(9) }]) await expect(receive(v.envelope, ctx, opts)).rejects.toThrow();
    await expect(receive(v.envelope, context(v), opts, vectors[1].secret)).rejects.toThrow();
    expect(opts.claim).not.toHaveBeenCalled();
  });

  it('rejects every changed envelope field, malformed encoding and oversized input', async () => {
    const opts = options();
    const edits = [{ type: 'other' }, { version: true }, { version: 2 }, { salt: null }, { iv: '' },
      { ciphertext: undefined }, { extra: true }, { salt: `${v.envelope.salt}=` }, { iv: 'AA' }];
    for (const field of ['salt', 'iv', 'ciphertext']) {
      const bytes = fromBase64Url(v.envelope[field]); bytes[0] ^= 1;
      edits.push({ [field]: toBase64Url(bytes) });
    }
    for (const edit of edits) await expect(receive({ ...v.envelope, ...edit }, context(v), opts)).rejects.toThrow();
    for (const text of ['null', '[]', '1', '{', 'a'.repeat(1025)]) {
      await expect(receiveCircleAlert(await importSecret(fromHex(v.secret)), context(v), text, opts)).rejects.toThrow();
    }
    expect(opts.claim).not.toHaveBeenCalled();
  });

  it('checks clock boundaries and rechecks after a slow storage write', async () => {
    await expect(receive(v.envelope, context(v), options(v.event.created - 31))).rejects.toThrow();
    await expect(receive(v.envelope, context(v), options(v.event.created - 30))).resolves.toEqual(v.event);
    await expect(receive(v.envelope, context(v), options(v.event.expires - 1))).resolves.toEqual(v.event);
    for (const time of [v.event.expires, NaN, -1, 1.5]) await expect(receive(v.envelope, context(v), options(time))).rejects.toThrow();
    let time = v.event.created;
    await expect(receive(v.envelope, context(v), { now: () => time, claim: async () => { time = v.event.expires; return true; } })).rejects.toThrow();
  });

  it('fails closed on replay, concurrent receipt, missing storage and storage failure', async () => {
    const seen = new Set();
    const opts = { now: () => v.event.created, claim: async id => { if (seen.has(id)) return false; seen.add(id); return true; } };
    const results = await Promise.allSettled([receive(v.envelope, context(v), opts), receive(v.envelope, context(v), opts)]);
    expect(results.map(value => value.status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(receive(v.envelope, context(v), opts)).rejects.toThrow();
    for (const claim of [undefined, async () => undefined, async () => 'true', async () => { throw new Error('disk full'); }]) {
      await expect(receive(v.envelope, context(v), { now: () => v.event.created, claim })).rejects.toThrow();
    }
  });

  it('rejects authenticated but invalid schemas, noncanonical encoding and padding', async () => {
    // Test malformed plaintext from a paired sender, not only relay tampering.
    const key = await crypto.subtle.importKey('raw', fromHex(v.key), 'AES-GCM', false, ['encrypt']);
    const ctx = context(v);
    const aad = new Uint8Array([...utf8('p2pmfa-circle-alert-v1'), ...ctx.pairId, ...new Uint8Array(8), 0]);
    const valid = ['slow-down', v.event.id, v.event.created, v.event.expires, v.event.reason, v.event.practice];
    const invalid = [null, {}, [...valid, 'extra'], ['approve', ...valid.slice(1)],
      valid.map((x, i) => i === 4 ? 'http://bad' : x), valid.map((x, i) => i === 5 ? 'false' : x),
      valid.map((x, i) => i === 3 ? v.event.created + 601 : x), valid.map((x, i) => i === 2 ? -1 : x)];
    const texts = [...invalid.map(value => JSON.stringify(value).padEnd(256)), JSON.stringify(valid).padEnd(256, '\t'), JSON.stringify(valid, null, 1).padEnd(256)];
    for (const text of texts) {
      const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: fromBase64Url(v.envelope.iv), additionalData: aad }, key, utf8(text)));
      const opts = options();
      await expect(receive({ ...v.envelope, ciphertext: toBase64Url(ciphertext) }, ctx, opts)).rejects.toThrow();
      expect(opts.claim).not.toHaveBeenCalled();
    }
  });

  it('validates caller context and creation inputs', async () => {
    const secret = await importSecret(fromHex(v.secret));
    for (const ctx of [{ ...context(v), epoch: -1 }, { ...context(v), direction: 'other' }, { ...context(v), pairId: new Uint8Array(15) }]) {
      await expect(sealCircleAlert(secret, ctx, v.event)).rejects.toThrow();
    }
    for (const edit of [{ reason: 'other' }, { practice: undefined }, { created: 1.5 }, { expires: v.event.created }, { expires: v.event.created + 601 }]) {
      await expect(sealCircleAlert(secret, context(v), { ...v.event, ...edit })).rejects.toThrow();
    }
  });
});
