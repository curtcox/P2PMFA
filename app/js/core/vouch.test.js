import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromHex, toHex } from './bytes.js';
import { importSecret, ratchet } from './protocol.js';
import {
  createVouchToken,
  decodeVouchRequest,
  decodeVouchToken,
  encodeVouchRequest,
  matchVouchRequests,
  verifyVouchToken,
  vouchKey,
  vouchTag,
} from './vouch.js';

const VECTORS = JSON.parse(readFileSync(new URL('../../../spec/vouch-vectors.json', import.meta.url), 'utf8'));

describe('circle vouching v1 (spec/vouch-v1.md)', () => {
  it('matches every vector from spec/vouch-vectors.json', async () => {
    expect(encodeVouchRequest({ targetPairId: VECTORS.target_pair_id, targetRole: 'a' })).toBe(VECTORS.requests.a);
    expect(encodeVouchRequest({ targetPairId: VECTORS.target_pair_id, targetRole: 'b' })).toBe(VECTORS.requests.b);
    expect(decodeVouchRequest(VECTORS.requests.a)).toEqual({ targetPairId: VECTORS.target_pair_id, targetRole: 'a' });
    expect(decodeVouchRequest(VECTORS.requests.b)).toEqual({ targetPairId: VECTORS.target_pair_id, targetRole: 'b' });

    for (const v of VECTORS.vouches) {
      const secret = await importSecret(fromHex(v.voucher_secret));
      const key = await vouchKey(secret, v.direction);
      const tag = await vouchTag(key, v.voucher_pair_id, v.target_pair_id, v.issued_at, v.target_role);
      expect(toHex(tag)).toBe(v.tag);

      const voucherPair = { id: v.voucher_pair_id, name: 'Carol', role: v.voucher_role, trust: 'in-person', secret };
      const token = await createVouchToken({
        voucherPair,
        targetPairId: v.target_pair_id,
        targetRole: v.target_role,
        issuedAt: v.issued_at,
      });
      expect(token).toBe(v.token);

      const recipientVoucherPair = {
        id: v.voucher_pair_id,
        name: 'Carol',
        role: v.recipient_role_in_voucher_pair,
        trust: 'in-person',
        secret,
      };
      const targetPair = { id: v.target_pair_id, name: 'Bob', role: v.target_role, trust: 'remote' };
      const verified = await verifyVouchToken({
        tokenText: token,
        targetPair,
        localPairs: [targetPair, recipientVoucherPair],
        nowSeconds: v.issued_at + 60,
      });
      expect(verified.voucherPair.id).toBe(v.voucher_pair_id);
      expect(verified.issuedAt).toBe(v.issued_at);
    }
  });

  it('detects MITM pair ID mismatch and same-role reflection in matchVouchRequests', () => {
    const reqA = encodeVouchRequest({ targetPairId: VECTORS.target_pair_id, targetRole: 'a' });
    const reqB = encodeVouchRequest({ targetPairId: VECTORS.target_pair_id, targetRole: 'b' });
    const otherId = 'ff'.repeat(16);
    const reqOtherB = encodeVouchRequest({ targetPairId: otherId, targetRole: 'b' });

    expect(matchVouchRequests(reqA, reqB)).toEqual({
      targetPairId: VECTORS.target_pair_id,
      firstRole: 'a',
      secondRole: 'b',
    });
    expect(() => matchVouchRequests(reqA, reqOtherB)).toThrow(/do NOT match/i);
    expect(() => matchVouchRequests(reqA, reqA)).toThrow(/same side/i);
  });

  it('rejects non-in-person vouchers, wrong target, reflection, tampering, expiry, future time and ratcheted keys', async () => {
    const v = VECTORS.vouches[0];
    const secret = await importSecret(fromHex(v.voucher_secret));
    const voucherOnRecipient = {
      id: v.voucher_pair_id,
      name: 'Carol',
      role: v.recipient_role_in_voucher_pair,
      trust: 'in-person',
      secret,
    };
    const targetPair = { id: v.target_pair_id, name: 'Bob', role: v.target_role, trust: 'remote' };

    // Non-in-person cannot create a vouch
    await expect(createVouchToken({
      voucherPair: { ...voucherOnRecipient, role: v.voucher_role, trust: 'remote-vouched' },
      targetPairId: v.target_pair_id,
      targetRole: v.target_role,
      issuedAt: v.issued_at,
    })).rejects.toThrow(/in person/i);

    // Non-in-person voucher pair on recipient cannot verify
    await expect(verifyVouchToken({
      tokenText: v.token,
      targetPair,
      localPairs: [targetPair, { ...voucherOnRecipient, trust: 'remote-vouched' }],
      nowSeconds: v.issued_at + 10,
    })).rejects.toThrow(/not paired in person/i);

    // Cannot downgrade in-person pair
    await expect(verifyVouchToken({
      tokenText: v.token,
      targetPair: { ...targetPair, trust: 'in-person' },
      localPairs: [voucherOnRecipient],
      nowSeconds: v.issued_at + 10,
    })).rejects.toThrow(/already paired in person/i);

    // Reflection: using voucher's own role on recipient fails direction check
    await expect(verifyVouchToken({
      tokenText: v.token,
      targetPair,
      localPairs: [targetPair, { ...voucherOnRecipient, role: v.voucher_role }],
      nowSeconds: v.issued_at + 10,
    })).rejects.toThrow(/does not match/i);

    // Wrong target role fails
    await expect(verifyVouchToken({
      tokenText: v.token,
      targetPair: { ...targetPair, role: 'b' },
      localPairs: [voucherOnRecipient],
      nowSeconds: v.issued_at + 10,
    })).rejects.toThrow(/different pairing or person/i);

    // Expired token (> 7 days) fails
    await expect(verifyVouchToken({
      tokenText: v.token,
      targetPair,
      localPairs: [targetPair, voucherOnRecipient],
      nowSeconds: v.issued_at + VECTORS.max_age_seconds + 1,
    })).rejects.toThrow(/7 days/i);

    // Future token (> 5 min skew) fails
    await expect(verifyVouchToken({
      tokenText: v.token,
      targetPair,
      localPairs: [targetPair, voucherOnRecipient],
      nowSeconds: v.issued_at - VECTORS.max_future_skew_seconds - 1,
    })).rejects.toThrow(/future/i);

    // Tampered tag fails
    const parsed = decodeVouchToken(v.token);
    const badTag = new Uint8Array(parsed.tag);
    badTag[0] ^= 0xff;
    const tampered = `P2PMFAV1.${Buffer.from(JSON.stringify({
      t: 'v',
      pid: Buffer.from(fromHex(parsed.targetPairId)).toString('base64url'),
      r: parsed.targetRole,
      at: parsed.issuedAt,
      vpid: Buffer.from(fromHex(parsed.voucherPairId)).toString('base64url'),
      tag: Buffer.from(badTag).toString('base64url'),
    })).toString('base64url')}`;
    await expect(verifyVouchToken({
      tokenText: tampered,
      targetPair,
      localPairs: [targetPair, voucherOnRecipient],
      nowSeconds: v.issued_at + 10,
    })).rejects.toThrow(/does not match/i);

    // Ratcheted voucher secret rejects old-epoch vouch
    const nextSecret = await ratchet(secret);
    await expect(verifyVouchToken({
      tokenText: v.token,
      targetPair,
      localPairs: [targetPair, { ...voucherOnRecipient, secret: nextSecret }],
      nowSeconds: v.issued_at + 10,
    })).rejects.toThrow(/does not match/i);
  });
});
