import { describe, expect, it } from 'vitest';
import vectors from '../../../spec/link-vectors.json';
import { fromBase64Url, fromHex, toBase64Url } from './bytes.js';
import { importSecret } from './protocol.js';
import { importPresenceKey, newPresenceKey } from './presence.js';
import { LINK_TOKEN_LENGTH, decodeLinkToken, linkStatus, openLink, sealLink } from './link-sign.js';

const context = v => ({ ...v.context, pairId: fromBase64Url(v.context.pairId) });
const flip = ctx => ({ ...ctx, direction: ctx.direction === 'a2b' ? 'b2a' : 'a2b' });

describe('FK2 signed links', () => {
  it('opens the independent Python vectors only for their pair, direction and pinned key', async () => {
    const secret = await importSecret(fromHex(vectors.secret));
    for (const v of vectors.vectors) {
      const ctx = context(v), key = await importPresenceKey(v.publicKey), parts = decodeLinkToken(v.token);
      expect(v.token).toHaveLength(LINK_TOKEN_LENGTH);
      const proof = await openLink(secret, key, ctx, parts);
      expect(proof).toEqual({ cid: vectors.cid, issued: v.issued, expires: v.expires });
      expect(linkStatus(proof, vectors.cid, v.issued)).toBe('ok');
      expect(await openLink(secret, key, flip(ctx), parts)).toBeNull();
      expect(await openLink(secret, key, { ...ctx, epoch: ctx.epoch + 1 }, parts)).toBeNull();
      expect(await openLink(await importSecret(new Uint8Array(32).fill(9)), key, ctx, parts)).toBeNull();
      const other = vectors.vectors.find(w => w !== v);
      await expect(openLink(secret, await importPresenceKey(other.publicKey), ctx, parts)).rejects.toMatchObject({ reason: 'signature' });
    }
  });

  it('round-trips with fresh WebCrypto keys and reports time and document mismatches plainly', async () => {
    const secret = await importSecret(fromHex(vectors.secret)), ctx = context(vectors.vectors[0]), keys = await newPresenceKey();
    const token = await sealLink(secret, keys.privateKey, ctx, { cid: vectors.cid, issued: 1000 });
    expect(token).toHaveLength(LINK_TOKEN_LENGTH);
    const proof = await openLink(secret, keys.publicKey, ctx, decodeLinkToken(token));
    expect(proof.expires).toBe(1000 + 30 * 86400);
    expect(linkStatus(proof, vectors.cid.slice(0, -1) + 'Q', 1000)).toBe('wrong-document');
    expect(linkStatus(proof, vectors.cid, 1000 - 301)).toBe('not-yet');
    expect(linkStatus(proof, vectors.cid, proof.expires)).toBe('expired');
    await expect(sealLink(secret, keys.privateKey, ctx, { cid: vectors.cid, issued: 1, expires: 2 + 31_622_400 })).rejects.toThrow();
    await expect(sealLink(secret, keys.privateKey, ctx, { cid: 'short', issued: 1 })).rejects.toThrow();
  });

  it('refuses malformed or tampered tokens before or during opening', async () => {
    const secret = await importSecret(fromHex(vectors.secret)), v = vectors.vectors[0], ctx = context(v), key = await importPresenceKey(v.publicKey);
    for (const bad of ['', v.token.slice(1), v.token + 'A', v.token.replace('P2PMFA-LINK1.', 'P2PMFA-LINK2.'), v.token.slice(0, -1) + '!', 'x'.repeat(10000)]) {
      expect(() => decodeLinkToken(bad)).toThrow(expect.objectContaining({ reason: 'format' }));
    }
    const raw = fromBase64Url(v.token.slice(13)); raw[100] ^= 1;
    expect(await openLink(secret, key, ctx, decodeLinkToken('P2PMFA-LINK1.' + toBase64Url(raw)))).toBeNull();
  });
});
