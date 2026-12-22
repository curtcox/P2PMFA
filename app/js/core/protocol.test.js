import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromHex, toHex } from './bytes.js';
import * as p from './protocol.js';

const V = JSON.parse(readFileSync(new URL('../../../spec/test-vectors.json', import.meta.url), 'utf8'));
const P = V.pairing;

async function pairBoth() {
  const a = await p.pairingKeysFromPrivate(fromHex(P.a_private), fromHex(P.a_nonce));
  const b = await p.pairingKeysFromPrivate(fromHex(P.b_private), fromHex(P.b_nonce));
  const common = { pubA: a.pub, nonceA: a.nonce, pubB: b.pub, nonceB: b.nonce };
  return {
    a, b,
    resultA: await p.finishPairing({ role: 'a', privateKey: a.privateKey, ...common }),
    resultB: await p.finishPairing({ role: 'b', privateKey: b.privateKey, ...common }),
  };
}

describe('spec vectors', () => {
  it('uses the same constants', () => {
    expect(V.version).toBe(p.VERSION);
    expect(V.code_period_seconds).toBe(p.CODE_PERIOD_SECONDS);
  });

  it('names each side\'s directions once: one sends where the other receives', () => {
    const a = { role: 'a' }, b = { role: 'b' };
    expect([p.outgoing(a), p.incoming(a)]).toEqual(['a2b', 'b2a']);
    expect([p.outgoing(b), p.incoming(b)]).toEqual(['b2a', 'a2b']);
    expect(p.DIRECTIONS.map(p.opposite)).toEqual(['b2a', 'a2b']);
  });

  it('pairing: public keys, commitment, transcript, shared secret, pair id', async () => {
    const { a, b, resultA, resultB } = await pairBoth();
    expect(toHex(a.pub)).toBe(P.a_public);
    expect(toHex(b.pub)).toBe(P.b_public);
    expect(toHex(await p.commitment(a.pub, a.nonce))).toBe(P.commitment);
    expect(await p.checkCommitment(fromHex(P.commitment), a.pub, a.nonce)).toBe(true);
    expect(await p.checkCommitment(fromHex(P.commitment), b.pub, a.nonce)).toBe(false);
    expect(toHex(await p.transcriptHash(a.pub, a.nonce, b.pub, b.nonce))).toBe(P.transcript);
    expect(toHex(await p.sharedSecret(a.privateKey, b.pub))).toBe(P.shared);
    expect(toHex(resultA.pairId)).toBe(P.pair_id);
    expect(toHex(resultB.pairId)).toBe(P.pair_id);
    expect(resultA.confirm).toEqual(V.epochs[0].confirm_words);
    expect(resultB.confirm).toEqual(V.epochs[0].confirm_words);
  });

  it('pair secrets are not extractable', async () => {
    const { resultA } = await pairBoth();
    expect(resultA.secret.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', resultA.secret)).rejects.toThrow();
  });

  for (const epoch of V.epochs) {
    it(`epoch ${epoch.epoch}: ratchet, confirm, direction keys, codes, responses`, async () => {
      let secret = (await pairBoth()).resultA.secret;
      for (let i = 0; i < epoch.epoch; i++) secret = await p.ratchet(secret);
      // Compare with the raw values through a parallel extractable chain built from the vector.
      const raw = await p.importSecret(fromHex(epoch.pair_secret));
      expect(await p.confirmWords(secret)).toEqual(epoch.confirm_words);
      expect(await p.confirmWords(raw)).toEqual(epoch.confirm_words);
      expect(toHex(await p.subBits(secret, 'p2pmfa-v0 dir a2b', 32))).toBe(epoch.a2b_key);
      expect(toHex(await p.subBits(secret, 'p2pmfa-v0 dir b2a', 32))).toBe(epoch.b2a_key);
      const a2b = await p.directionKey(secret, 'a2b');
      const b2a = await p.directionKey(secret, 'b2a');
      for (const c of epoch.codes) {
        expect(p.windowAt(c.unix_seconds)).toBe(c.window);
        expect(await p.codeWords(a2b, c.window)).toEqual(c.a2b);
        expect(await p.codeWords(b2a, c.window)).toEqual(c.b2a);
      }
      for (const r of epoch.responses) {
        const challenge = fromHex(r.challenge);
        expect(p.challengeKind(challenge)).toBe(r.kind);
        expect(await p.responseWords(a2b, challenge)).toEqual(r.a_proves_to_b);
        expect(await p.responseWords(b2a, challenge)).toEqual(r.b_proves_to_a);
      }
    });
  }

  it('grid', async () => {
    const key = await p.importHmac(fromHex(V.grid.secret));
    expect(await p.gridId(key)).toBe(V.grid.id);
    for (let r = 0; r < p.GRID_ROWS.length; r++) {
      for (let c = 0; c < p.GRID_COLS; c++) {
        expect(await p.gridCell(key, r, c)).toEqual(V.grid.cells[p.cellName(r, c)]);
      }
    }
  });
});

describe('behavior', () => {
  it('accepts codes from neighbouring windows only', async () => {
    const { resultA } = await pairBoth();
    const key = await p.directionKey(resultA.secret, 'a2b');
    const now = 1764633700;
    const w = p.windowAt(now);
    expect(await p.checkCode(key, await p.codeWords(key, w), now)).toBe(true);
    expect(await p.checkCode(key, await p.codeWords(key, w - 1), now)).toBe(true);
    expect(await p.checkCode(key, await p.codeWords(key, w + 1), now)).toBe(true);
    expect(await p.checkCode(key, await p.codeWords(key, w - 2), now)).toBe(false);
    expect(await p.checkCode(key, ['apple', 'apple', 'apple'], now)).toBe(false);
  });

  it('codes differ by direction so one person cannot pose as the other', async () => {
    const { resultA } = await pairBoth();
    const a2b = await p.directionKey(resultA.secret, 'a2b');
    const b2a = await p.directionKey(resultA.secret, 'b2a');
    expect(await p.codeWords(a2b, 5)).not.toEqual(await p.codeWords(b2a, 5));
  });

  it('challenges carry their kind', () => {
    for (const kind of p.KINDS) {
      for (let i = 0; i < 20; i++) expect(p.challengeKind(p.makeChallenge(kind))).toBe(kind);
    }
    expect(() => p.makeChallenge('nope')).toThrow();
  });

  it('rejects the same key on both sides and bad nonces', async () => {
    const a = await p.pairingKeysFromPrivate(fromHex(P.a_private), fromHex(P.a_nonce));
    await expect(p.finishPairing({ role: 'a', privateKey: a.privateKey, pubA: a.pub, nonceA: a.nonce, pubB: a.pub, nonceB: a.nonce })).rejects.toThrow();
    await expect(p.finishPairing({ role: 'a', privateKey: a.privateKey, pubA: a.pub, nonceA: new Uint8Array(3), pubB: fromHex(P.b_public), nonceB: a.nonce })).rejects.toThrow();
  });

  it('rejects a low-order public key', async () => {
    const a = await p.newPairingKeys();
    await expect(p.sharedSecret(a.privateKey, new Uint8Array(32))).rejects.toThrow();
  });

  it('a fresh pairing agrees on both sides', async () => {
    const a = await p.newPairingKeys();
    const b = await p.newPairingKeys();
    const common = { pubA: a.pub, nonceA: a.nonce, pubB: b.pub, nonceB: b.nonce };
    const ra = await p.finishPairing({ role: 'a', privateKey: a.privateKey, ...common });
    const rb = await p.finishPairing({ role: 'b', privateKey: b.privateKey, ...common });
    expect(toHex(ra.pairId)).toBe(toHex(rb.pairId));
    expect(ra.confirm).toEqual(rb.confirm);
  });
});
