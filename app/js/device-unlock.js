/** Local WebAuthn gate. This protects the UI, not keys against hostile same-origin script.
 * Assertion checks follow https://www.w3.org/TR/webauthn-3/#sctn-verifying-assertion.
 * No attestation, server, account, or biometric data is requested or stored by this app.
 */
import { concat, equalBytes, randomBytes, toBase64Url, utf8 } from './core/bytes.js';
import { getSetting, setSetting } from './store.js';

const SETTING = 'deviceUnlock';
/** The credential that unlocks this app, or nothing when device unlock is off. */
export const savedUnlock = () => getSetting(SETTING);
export const saveUnlock = (credential) => setSetting(SETTING, credential);
export const turnOffUnlock = () => setSetting(SETTING, null);

const digest = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const invalid = () => { throw new Error('The device did not unlock. Try again.'); };

function clientData(bytes, type, challenge, origin) {
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (data.type !== type || data.challenge !== toBase64Url(challenge) || data.origin !== origin || data.crossOrigin === true) invalid();
}

async function authenticatorData(bytes, rpId) {
  const data = new Uint8Array(bytes);
  // UP and UV are both required, not merely requested from the browser.
  if (data.length < 37 || (data[32] & 5) !== 5 || !equalBytes(data.slice(0, 32), await digest(utf8(rpId)))) invalid();
  return data;
}

/** Convert ES256's DER pair of positive integers to WebCrypto's fixed-width r || s. */
export function es256Signature(bytes) {
  const der = new Uint8Array(bytes);
  if (der[0] !== 0x30 || der[1] !== der.length - 2) invalid();
  const out = new Uint8Array(64);
  let pos = 2;
  for (const offset of [0, 32]) {
    if (der[pos++] !== 2) invalid();
    const size = der[pos++];
    if (!size || size > 33 || pos + size > der.length || (der[pos] & 0x80)) invalid();
    let part = der.slice(pos, pos + size);
    pos += size;
    if (part.length > 1 && part[0] === 0) {
      if (!(part[1] & 0x80)) invalid();
      part = part.slice(1);
    }
    if (part.length > 32) invalid();
    out.set(part, offset + 32 - part.length);
  }
  if (pos !== der.length) invalid();
  return out;
}

export async function verifyAssertion(credential, saved, challenge, origin, rpId) {
  if (credential?.type !== 'public-key' || !equalBytes(new Uint8Array(credential.rawId), saved.id)) invalid();
  const response = credential.response;
  clientData(response.clientDataJSON, 'webauthn.get', challenge, origin);
  const auth = await authenticatorData(response.authenticatorData, rpId);
  const signed = concat(auth, await digest(response.clientDataJSON));
  const key = await crypto.subtle.importKey('spki', saved.publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, es256Signature(response.signature), signed))) invalid();
}

const SECURITY_KEY_TRANSPORTS = ['usb', 'nfc', 'ble', 'hybrid'];

export async function unlockAvailable() {
  return !!(globalThis.PublicKeyCredential && navigator.credentials &&
    await globalThis.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false));
}

export function securityKeyAvailable() {
  return !!(globalThis.PublicKeyCredential && navigator.credentials);
}

export async function enrollUnlock(signal, attachment = 'platform') {
  if (attachment !== 'platform' && attachment !== 'cross-platform') invalid();
  const challenge = randomBytes(32);
  const credential = await navigator.credentials.create({ signal, publicKey: {
    challenge, rp: { id: location.hostname, name: 'P2PMFA device unlock' },
    user: { id: randomBytes(32), name: 'local-device', displayName: 'This device' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { authenticatorAttachment: attachment, userVerification: 'required', residentKey: 'discouraged' },
    attestation: 'none', timeout: 60000,
  } });
  if (credential?.type !== 'public-key') invalid();
  const response = credential.response;
  clientData(response.clientDataJSON, 'webauthn.create', challenge, location.origin);
  await authenticatorData(response.getAuthenticatorData(), location.hostname);
  if (response.getPublicKeyAlgorithm() !== -7 || !response.getPublicKey()) invalid();
  const transports = attachment === 'cross-platform' ? [...SECURITY_KEY_TRANSPORTS] : ['internal'];
  const saved = { id: new Uint8Array(credential.rawId), publicKey: response.getPublicKey(), attachment, transports };
  // Prove the credential can be used before storing an opt-in that could lock out its owner.
  await authenticateUnlock(saved, signal);
  return saved;
}

export async function authenticateUnlock(saved, signal) {
  const challenge = randomBytes(32);
  const transports = Array.isArray(saved.transports) && saved.transports.length ? saved.transports : ['internal'];
  const credential = await navigator.credentials.get({ signal, publicKey: {
    challenge, rpId: location.hostname, userVerification: 'required', timeout: 60000,
    allowCredentials: [{ type: 'public-key', id: saved.id, transports }],
  } });
  await verifyAssertion(credential, saved, challenge, location.origin, location.hostname);
}
