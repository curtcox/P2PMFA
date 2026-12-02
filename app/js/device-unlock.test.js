import { describe, expect, it } from 'vitest';
import { concat, randomBytes, toBase64Url, utf8 } from './core/bytes.js';
import { es256Signature, verifyAssertion } from './device-unlock.js';

const origin = 'https://app.p2pmfa.org';
const rpId = 'app.p2pmfa.org';
const sha = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));

// Test fixture formatting only: WebCrypto emits r || s, authenticators return DER.
function derSignature(raw) {
  const parts = [raw.slice(0, 32), raw.slice(32)].map((part) => {
    while (part.length > 1 && part[0] === 0) part = part.slice(1);
    if (part[0] & 128) part = concat(new Uint8Array([0]), part);
    return concat(new Uint8Array([2, part.length]), part);
  });
  const body = concat(...parts);
  return concat(new Uint8Array([0x30, body.length]), body);
}

async function assertion({ flags = 5, type = 'webauthn.get', clientOrigin = origin, crossOrigin = false, clientChallenge, authRp = rpId } = {}) {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const challenge = randomBytes(32);
  const clientDataJSON = utf8(JSON.stringify({ type, origin: clientOrigin, challenge: clientChallenge || toBase64Url(challenge), crossOrigin }));
  const authenticatorData = concat(await sha(utf8(authRp)), new Uint8Array([flags, 0, 0, 0, 0]));
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, concat(authenticatorData, await sha(clientDataJSON))));
  const id = randomBytes(32);
  return {
    credential: { type: 'public-key', rawId: id, response: { clientDataJSON, authenticatorData, signature: derSignature(raw) } },
    saved: { id: id.slice(), publicKey: await crypto.subtle.exportKey('spki', keys.publicKey) }, challenge,
  };
}

const verify = ({ credential, saved, challenge }) => verifyAssertion(credential, saved, challenge, origin, rpId);

describe('local device unlock assertions', () => {
  it('verifies an ES256 signature with user presence and verification', async () => {
    await expect(verify(await assertion())).resolves.toBeUndefined();
  });

  it.each([
    { flags: 1 }, { flags: 4 }, { type: 'webauthn.create' },
    { clientOrigin: 'https://evil.example' }, { crossOrigin: true },
    { clientChallenge: 'replayed' }, { authRp: 'p2pmfa.org' },
  ])('rejects incorrect bindings even with a valid signature: %j', async (options) => {
    await expect(verify(await assertion(options))).rejects.toThrow();
  });

  it('rejects a different credential, replay, tampered data, and another public key', async () => {
    const a = await assertion();
    const b = await assertion();
    await expect(verify({ ...a, saved: b.saved })).rejects.toThrow();
    await expect(verify({ ...a, challenge: b.challenge })).rejects.toThrow();
    await expect(verify({ ...a, saved: { ...a.saved, publicKey: b.saved.publicKey } })).rejects.toThrow();
    a.credential.response.authenticatorData[36] ^= 1;
    await expect(verify(a)).rejects.toThrow();
  });

  it('rejects malformed, unsigned and truncated responses', async () => {
    await expect(verifyAssertion(null, {}, randomBytes(32), origin, rpId)).rejects.toThrow();
    const a = await assertion();
    a.credential.response.authenticatorData = new Uint8Array(32);
    await expect(verify(a)).rejects.toThrow();
    for (const bytes of [[], [0x30, 0], [0x30, 3, 2, 1, 128], [0x30, 7, 2, 2, 0, 1, 2, 1, 1]]) {
      expect(() => es256Signature(new Uint8Array(bytes))).toThrow();
    }
  });
});
