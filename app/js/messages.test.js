import { describe, expect, it } from 'vitest';
import { decode, encode, PREFIX } from './messages.js';

const bytes = (n, v) => new Uint8Array(n).fill(v);

describe('pairing messages', () => {
  it('round-trips each message type', () => {
    const m1 = decode(encode({ t: 'm1', commit: bytes(32, 1), name: ' Grandma\u0007 ' }), 'm1');
    expect(m1.commit).toEqual(bytes(32, 1));
    expect(m1.name).toBe('Grandma');
    const m2 = decode(encode({ t: 'm2', pub: bytes(32, 2), nonce: bytes(16, 3), name: 'Sam' }), 'm2');
    expect([m2.pub, m2.nonce, m2.name]).toEqual([bytes(32, 2), bytes(16, 3), 'Sam']);
    const m3 = decode(encode({ t: 'm3', pub: bytes(32, 4), nonce: bytes(16, 5) }), 'm3');
    expect([m3.pub, m3.nonce]).toEqual([bytes(32, 4), bytes(16, 5)]);
  });

  it('rejects other text, wrong steps and bad lengths', () => {
    expect(() => decode('hello', 'm1')).toThrow(/not a P2PMFA/);
    expect(() => decode(PREFIX + '!!!', 'm1')).toThrow(/damaged/);
    expect(() => decode(encode({ t: 'm3', pub: bytes(32, 4), nonce: bytes(16, 5) }), 'm1')).toThrow(/third code/);
    const bad = PREFIX + Buffer.from(JSON.stringify({ t: 'm2', pub: 'AAAA', n: 'AAAA' })).toString('base64url');
    expect(() => decode(bad, 'm2')).toThrow(/32 bytes/);
  });

  it('caps names at 40 characters', () => {
    expect(decode(encode({ t: 'm1', commit: bytes(32, 1), name: 'x'.repeat(100) }), 'm1').name).toHaveLength(40);
  });
});
