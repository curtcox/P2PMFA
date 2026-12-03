import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { fromBase64Url, fromHex } from './bytes.js';
import { importSecret } from './protocol.js';
import { exportPresenceKey, importPresenceKey, makePresenceOffer, newPresenceKey, newPresenceQuestion, presenceConfirmation,
  presenceDigest, readPresenceOffer, receivePresence, sealPresence } from './presence.js';

const vectors = JSON.parse(readFileSync(new URL('../../../spec/presence-vectors.json', import.meta.url)));
const context = v => ({ ...v.context, pairId: fromBase64Url(v.context.pairId) });

describe('signed side-channel presence format', () => {
  it('agrees with the independent Python signatures, key offers, digests and confirmation words', async () => {
    for (const v of vectors.vectors) {
      const ctx = context(v), secret = await importSecret(fromHex(v.secret)), claim = vi.fn(async () => true);
      const result = await receivePresence(secret, await importPresenceKey(v.publicKey), ctx, JSON.stringify(v.envelope), { claim, now: () => v.event[2] });
      expect(result.id).toBe(v.event[1]); expect(result.phase).toBe(v.event[0]);
      expect(claim).toHaveBeenCalledTimes(1);
      const offer = await readPresenceOffer(secret, ctx, v.offer);
      expect(offer.raw).toBe(v.publicKey);
      expect(await makePresenceOffer(secret, ctx, await importPresenceKey(v.publicKey))).toBe(v.offer);
      if (result.phase === 'question') expect(await presenceDigest(ctx, result)).toBe(vectors.questionDigest);
    }
    expect(await presenceConfirmation(context(vectors.vectors[0]), ...vectors.vectors.map(v => v.publicKey))).toEqual(vectors.confirmation);
  });

  it('uses independent non-extractable signing keys and verifies before replay claim', async () => {
    const v = vectors.vectors[0], ctx = context(v), secret = await importSecret(fromHex(v.secret));
    const a = await newPresenceKey(), b = await newPresenceKey();
    expect(a.privateKey.extractable).toBe(false);
    expect(await exportPresenceKey(a.publicKey)).not.toBe(await exportPresenceKey(b.publicKey));
    const event = newPresenceQuestion({ kind: 'secret', created: v.event[2], practice: true });
    const wire = await sealPresence(secret, a.privateKey, ctx, event), claim = vi.fn(async () => true);
    await expect(receivePresence(secret, b.publicKey, ctx, wire, { claim, now: () => event.created })).rejects.toThrow('could not be verified');
    expect(claim).not.toHaveBeenCalled();
    expect(await receivePresence(secret, a.publicKey, ctx, wire, { claim, now: () => event.created })).toMatchObject(event);
  });

  it('rejects reflection, wrong epoch/pair, expired messages, tampering, wrong offers and replay claims', async () => {
    const v = vectors.vectors[0], ctx = context(v), secret = await importSecret(fromHex(v.secret)), key = await importPresenceKey(v.publicKey);
    const claim = vi.fn(async () => false), wire = JSON.stringify(v.envelope);
    for (const other of [{ ...ctx, direction: 'b2a' }, { ...ctx, epoch: ctx.epoch + 1 }, { ...ctx, pairId: new Uint8Array(16) }]) {
      await expect(receivePresence(secret, key, other, wire, { claim, now: () => v.event[2] })).rejects.toThrow();
      await expect(readPresenceOffer(secret, other, v.offer)).rejects.toThrow();
    }
    await expect(receivePresence(secret, key, ctx, wire, { claim, now: () => v.event[3] })).rejects.toThrow('not current');
    const changed = { ...v.envelope, ciphertext: v.envelope.ciphertext.slice(0, -2) + 'AA' };
    await expect(receivePresence(secret, key, ctx, JSON.stringify(changed), { claim, now: () => v.event[2] })).rejects.toThrow();
    expect(claim).not.toHaveBeenCalled();
    await expect(receivePresence(secret, key, ctx, wire, { claim, now: () => v.event[2] })).rejects.toThrow('already received');
  });
});
