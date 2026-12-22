/**
 * P2PMFA protocol v0 (spec/protocol-v0.md) on WebCrypto only: X25519, HKDF-SHA256,
 * HMAC-SHA256, SHA-256. No custom primitives. spec/test-vectors.json is checked against this
 * file by protocol.test.js and against the independent Python reference in spec/reference/.
 *
 * Pair secrets are held as non-extractable HKDF CryptoKeys; direction keys as non-extractable
 * HMAC CryptoKeys. Raw secret bytes exist only briefly while a key is being created.
 */
import { concat, equalBytes, u64be, utf8 } from './bytes.js';
import { toWords } from './words.js';

export const VERSION = 0;
export const CODE_PERIOD_SECONDS = 300;
/** Windows accepted around "now" when checking an everyday code (clock drift, slow speech). */
export const CODE_WINDOW_SLACK = 1;
export const KINDS = Object.freeze(['money', 'secret', 'pickup', 'other']);
export const GRID_ROWS = 'ABCDEF';
export const GRID_COLS = 6;
/** A saved pair's ID as text: the 16 pair-id bytes in lowercase hex. */
export const PAIR_ID_PATTERN = '[0-9a-f]{32}';
const PAIR_ID = new RegExp(`^${PAIR_ID_PATTERN}$`);
export const isPairId = (value) => typeof value === 'string' && PAIR_ID.test(value);
export const DIRECTIONS = Object.freeze(['a2b', 'b2a']);

/** The direction this device proves or sends in for a saved pair ('a2b' = A to B). */
export const outgoing = (pair) => (pair.role === 'a' ? 'a2b' : 'b2a');
/** The direction the other person proves or sends in for a saved pair. */
export const incoming = (pair) => opposite(outgoing(pair));
export const opposite = (direction) => (direction === 'a2b' ? 'b2a' : 'a2b');

const subtle = () => globalThis.crypto.subtle;
const label = (text) => utf8(text);

async function sha256(...parts) {
  return new Uint8Array(await subtle().digest('SHA-256', concat(...parts)));
}

async function hkdfBits(key, salt, info, length) {
  const bits = await subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: label(info) }, key, length * 8);
  return new Uint8Array(bits);
}

/** Imports 32 raw secret bytes as a non-extractable HKDF key. */
export function importSecret(raw) {
  if (raw.length !== 32) throw new Error('secret must be 32 bytes');
  return subtle().importKey('raw', raw, 'HKDF', false, ['deriveBits', 'deriveKey']);
}

/** Imports raw bytes as a non-extractable HMAC-SHA256 key. */
export function importHmac(raw) {
  return subtle().importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

async function hmac(key, ...parts) {
  return new Uint8Array(await subtle().sign('HMAC', key, concat(...parts)));
}

/** HKDF with no salt over a pair secret (spec: sub(K, label, L)). */
export function subBits(secretKey, info, length) {
  return hkdfBits(secretKey, new Uint8Array(0), info, length);
}

// ---- Pairing (A1) ----

/** A fresh X25519 key pair and 16-byte nonce for one pairing attempt. */
export async function newPairingKeys() {
  const keyPair = await subtle().generateKey({ name: 'X25519' }, false, ['deriveBits']);
  const pub = new Uint8Array(await subtle().exportKey('raw', keyPair.publicKey));
  return { privateKey: keyPair.privateKey, pub, nonce: crypto.getRandomValues(new Uint8Array(16)) };
}

/** For test vectors only: a key pair from fixed private bytes (PKCS#8 wrapping of RFC 8410). */
export async function pairingKeysFromPrivate(privRaw, nonce) {
  const pkcs8 = concat(Uint8Array.from([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20]), privRaw);
  const privateKey = await subtle().importKey('pkcs8', pkcs8, { name: 'X25519' }, true, ['deriveBits']);
  const jwk = await subtle().exportKey('jwk', privateKey);
  const publicKey = await subtle().importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x }, { name: 'X25519' }, true, []);
  const pub = new Uint8Array(await subtle().exportKey('raw', publicKey));
  return { privateKey, pub, nonce };
}

export function commitment(pubA, nonceA) {
  return sha256(label('p2pmfa-v0 commit'), pubA, nonceA);
}

export async function checkCommitment(commit, pubA, nonceA) {
  return equalBytes(commit, await commitment(pubA, nonceA));
}

export function transcriptHash(pubA, nonceA, pubB, nonceB) {
  return sha256(label('p2pmfa-v0 transcript'), pubA, nonceA, pubB, nonceB);
}

/** Raw X25519 shared secret; rejects low-order peer keys (all-zero output). */
export async function sharedSecret(privateKey, peerPub) {
  if (peerPub.length !== 32) throw new Error('public key must be 32 bytes');
  const peer = await subtle().importKey('raw', peerPub, { name: 'X25519' }, false, []);
  const shared = new Uint8Array(await subtle().deriveBits({ name: 'X25519', public: peer }, privateKey, 256));
  if (shared.every((b) => b === 0)) throw new Error('low-order public key');
  return shared;
}

/**
 * Finishes pairing on either side. Role 'a' is the initiator (sent the commitment), 'b' the
 * responder. Each side passes its own private key and its role.
 * @returns {Promise<{secret: CryptoKey, pairId: Uint8Array, confirm: string[]}>}
 */
export async function finishPairing({ role, privateKey, pubA, nonceA, pubB, nonceB }) {
  if (role !== 'a' && role !== 'b') throw new Error('bad role');
  if (equalBytes(pubA, pubB)) throw new Error('both sides used the same key');
  if (nonceA.length !== 16 || nonceB.length !== 16) throw new Error('nonces must be 16 bytes');
  const shared = await sharedSecret(privateKey, role === 'a' ? pubB : pubA);
  const t = await transcriptHash(pubA, nonceA, pubB, nonceB);
  const ikm = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const raw = await hkdfBits(ikm, t, 'p2pmfa-v0 pair secret', 32);
  shared.fill(0);
  const secret = await importSecret(raw);
  raw.fill(0);
  return { secret, pairId: await subBits(secret, 'p2pmfa-v0 pair id', 16), confirm: await confirmWords(secret) };
}

// ---- Secrets over time (A8) ----

/** The next epoch's pair secret. Both people must move forward together (spec §6). */
export async function ratchet(secretKey) {
  const raw = await subBits(secretKey, 'p2pmfa-v0 ratchet', 32);
  const next = await importSecret(raw);
  raw.fill(0);
  return next;
}

export async function confirmWords(secretKey) {
  return toWords(await subBits(secretKey, 'p2pmfa-v0 confirm', 3));
}

/** Non-extractable HMAC key for one direction ('a2b' = A proves to B). */
export async function directionKey(secretKey, direction) {
  if (!DIRECTIONS.includes(direction)) throw new Error('bad direction');
  const raw = await subBits(secretKey, `p2pmfa-v0 dir ${direction}`, 32);
  const key = await importHmac(raw);
  raw.fill(0);
  return key;
}

// ---- Everyday codes (A2) ----

export function windowAt(unixSeconds) {
  return Math.floor(unixSeconds / CODE_PERIOD_SECONDS);
}

export async function codeWords(dirKey, window) {
  return toWords((await hmac(dirKey, label('p2pmfa-v0 code'), u64be(window))).slice(0, 3));
}

/**
 * Checks heard words against the codes for the windows around `unixSeconds`.
 * @returns {Promise<boolean>}
 */
export async function checkCode(dirKey, heard, unixSeconds) {
  const w = windowAt(unixSeconds);
  let ok = false;
  for (let d = -CODE_WINDOW_SLACK; d <= CODE_WINDOW_SLACK; d++) {
    if (w + d < 0) continue;
    const expected = await codeWords(dirKey, w + d);
    if (sameWords(expected, heard)) ok = true;
  }
  return ok;
}

export function sameWords(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i].toLowerCase() === String(b[i]).toLowerCase() ? 0 : 1;
  return diff === 0;
}

// ---- Request-bound challenges (A3) ----

/** Two challenge bytes: the top two bits of the first byte say what is being requested. */
export function makeChallenge(kind, random2 = crypto.getRandomValues(new Uint8Array(2))) {
  const k = KINDS.indexOf(kind);
  if (k < 0) throw new Error('bad kind');
  return Uint8Array.from([(k << 6) | (random2[0] & 0x3f), random2[1]]);
}

export function challengeKind(challenge) {
  if (challenge.length !== 2) throw new Error('challenge must be 2 bytes');
  return KINDS[challenge[0] >> 6];
}

/** Response words, computed with the PROVER's direction key (prover → verifier). */
export async function responseWords(dirKey, challenge) {
  if (challenge.length !== 2) throw new Error('challenge must be 2 bytes');
  return toWords((await hmac(dirKey, label('p2pmfa-v0 response'), challenge)).slice(0, 3));
}

// ---- Paper grid (H2) ----

export async function gridId(gridKey) {
  const mac = await hmac(gridKey, label('p2pmfa-v0 grid id'));
  return Array.from(mac.slice(0, 4), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Two words for the cell at zero-based row and column. */
export async function gridCell(gridKey, row, col) {
  return toWords((await hmac(gridKey, label('p2pmfa-v0 grid'), Uint8Array.from([row, col]))).slice(0, 2));
}

export function cellName(row, col) {
  return `${GRID_ROWS[row]}${col + 1}`;
}
