/**
 * Offline circle vouching for remote pairs (spec/vouch-v1.md).
 * WebCrypto only: HKDF-SHA256 and HMAC-SHA256 over existing non-extractable pair secrets.
 */
import { concat, equalBytes, fromBase64Url, fromHex, toBase64Url, toHex, u64be, utf8 } from './bytes.js';
import { DIRECTIONS, importHmac, subBits } from './protocol.js';

export const VOUCH_PREFIX = 'P2PMFAV1.';
export const MAX_FUTURE_SKEW_SECONDS = 300;
export const MAX_AGE_SECONDS = 7 * 24 * 3600;
const MAX_MESSAGE_CHARS = 512;
const PAIR_ID_RE = /^[0-9a-f]{32}$/;
const ROLE_BYTES = Object.freeze({ a: Uint8Array.from([1]), b: Uint8Array.from([2]) });

const subtle = () => globalThis.crypto.subtle;

function checkPairIdHex(hex, label = 'pair ID') {
  if (typeof hex !== 'string' || !PAIR_ID_RE.test(hex)) throw new Error(`Invalid ${label}.`);
  return fromHex(hex);
}

function checkRole(role) {
  if (role !== 'a' && role !== 'b') throw new Error('Invalid pairing role.');
  return ROLE_BYTES[role];
}

function decodeExactBytes(text, expectedLength, label) {
  if (typeof text !== 'string' || !text) throw new Error(`Invalid ${label}.`);
  const bytes = fromBase64Url(text);
  if (bytes.length !== expectedLength || toBase64Url(bytes) !== text) throw new Error(`Invalid ${label}.`);
  return bytes;
}

function encodeEnvelope(obj) {
  return VOUCH_PREFIX + toBase64Url(utf8(JSON.stringify(obj)));
}

function decodeEnvelope(raw, expectedType, expectedKeys) {
  if (typeof raw !== 'string') throw new Error('That does not look like a P2PMFA vouch code.');
  const trimmed = raw.trim();
  if (!trimmed.startsWith(VOUCH_PREFIX) || trimmed.length > MAX_MESSAGE_CHARS) {
    throw new Error('That does not look like a P2PMFA vouch code.');
  }
  const body = trimmed.slice(VOUCH_PREFIX.length);
  let bytes;
  let obj;
  try {
    bytes = fromBase64Url(body);
    if (toBase64Url(bytes) !== body) throw new Error('non-canonical');
    obj = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('That vouch code is damaged or incomplete. Ask for it again.');
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error('That vouch code is not valid.');
  }
  const keys = Object.keys(obj).sort();
  if (keys.length !== expectedKeys.length || !keys.every((k, i) => k === expectedKeys[i])) {
    throw new Error('That vouch code is not the right kind.');
  }
  if (obj.t !== expectedType) {
    throw new Error(expectedType === 'vr' ? 'Expected a vouch request code, not a finished vouch.' : 'Expected a vouch code from a trusted person.');
  }
  return obj;
}

/** Derives the non-extractable HMAC-SHA256 vouch key for one direction of a pair secret. */
export async function vouchKey(secretKey, direction) {
  if (!DIRECTIONS.includes(direction)) throw new Error('bad direction');
  const raw = await subBits(secretKey, `p2pmfa-vouch-v1 key ${direction}`, 32);
  const key = await importHmac(raw);
  raw.fill(0);
  return key;
}

/** Computes the 16-byte truncated HMAC-SHA256 vouch tag. */
export async function vouchTag(key, voucherPairIdHex, targetPairIdHex, issuedAt, targetRole) {
  const vpid = checkPairIdHex(voucherPairIdHex, 'voucher pair ID');
  const tpid = checkPairIdHex(targetPairIdHex, 'target pair ID');
  const roleByte = checkRole(targetRole);
  if (!Number.isSafeInteger(issuedAt) || issuedAt < 0) throw new Error('Invalid vouch timestamp.');
  const mac = new Uint8Array(await subtle().sign(
    'HMAC',
    key,
    concat(utf8('p2pmfa-vouch-v1 tag'), vpid, tpid, u64be(issuedAt), roleByte),
  ));
  return mac.slice(0, 16);
}

/** Encodes a vouch request for a remote pair to share with a trusted in-person voucher. */
export function encodeVouchRequest({ targetPairId, targetRole }) {
  const pid = checkPairIdHex(targetPairId, 'target pair ID');
  checkRole(targetRole);
  return encodeEnvelope({ t: 'vr', pid: toBase64Url(pid), r: targetRole });
}

/** Decodes a vouch request code. */
export function decodeVouchRequest(text) {
  const obj = decodeEnvelope(text, 'vr', ['pid', 'r', 't']);
  const pid = decodeExactBytes(obj.pid, 16, 'pair ID');
  checkRole(obj.r);
  return { targetPairId: toHex(pid), targetRole: obj.r };
}

/** Checks two vouch requests from two people to ensure they share one pair ID and opposite roles. */
export function matchVouchRequests(firstText, secondText) {
  const first = decodeVouchRequest(firstText);
  const second = decodeVouchRequest(secondText);
  if (first.targetPairId !== second.targetPairId) {
    throw new Error('These two codes do NOT match. Someone may be in the middle of their remote pairing. Do not vouch; tell both people to stop and pair again.');
  }
  if (first.targetRole === second.targetRole) {
    throw new Error('Both codes came from the same side of the pairing. Ask the other person for their own code.');
  }
  return { targetPairId: first.targetPairId, firstRole: first.targetRole, secondRole: second.targetRole };
}

/** Issues an authenticated vouch token using an in-person pair with one recipient. */
export async function createVouchToken({ voucherPair, targetPairId, targetRole, issuedAt = Math.floor(Date.now() / 1000) }) {
  if (!voucherPair || voucherPair.trust !== 'in-person') {
    throw new Error('You can only vouch using someone you paired with in person.');
  }
  if (voucherPair.id === targetPairId) {
    throw new Error('A pair cannot vouch for itself.');
  }
  const direction = voucherPair.role === 'a' ? 'a2b' : 'b2a';
  const key = await vouchKey(voucherPair.secret, direction);
  const tag = await vouchTag(key, voucherPair.id, targetPairId, issuedAt, targetRole);
  return encodeEnvelope({
    t: 'v',
    pid: toBase64Url(checkPairIdHex(targetPairId, 'target pair ID')),
    r: targetRole,
    at: issuedAt,
    vpid: toBase64Url(checkPairIdHex(voucherPair.id, 'voucher pair ID')),
    tag: toBase64Url(tag),
  });
}

/** Decodes a vouch token without verifying its MAC yet. */
export function decodeVouchToken(text) {
  const obj = decodeEnvelope(text, 'v', ['at', 'pid', 'r', 't', 'tag', 'vpid']);
  const pid = decodeExactBytes(obj.pid, 16, 'target pair ID');
  const vpid = decodeExactBytes(obj.vpid, 16, 'voucher pair ID');
  const tag = decodeExactBytes(obj.tag, 16, 'vouch signature');
  checkRole(obj.r);
  if (!Number.isSafeInteger(obj.at) || obj.at < 0) throw new Error('Invalid vouch timestamp.');
  return { targetPairId: toHex(pid), targetRole: obj.r, issuedAt: obj.at, voucherPairId: toHex(vpid), tag };
}

/**
 * Verifies a vouch token against the target remote pair and the device's local pairs.
 * Requires the voucher pair to exist locally with trust === 'in-person'.
 */
export async function verifyVouchToken({ tokenText, targetPair, localPairs, nowSeconds = Math.floor(Date.now() / 1000) }) {
  if (!targetPair) throw new Error('Target pair not found.');
  if (targetPair.trust === 'in-person') {
    throw new Error('This pair was already paired in person and does not need a vouch.');
  }
  const parsed = decodeVouchToken(tokenText);
  if (parsed.targetPairId !== targetPair.id || parsed.targetRole !== targetPair.role) {
    throw new Error('This vouch code is for a different pairing or person.');
  }
  if (parsed.voucherPairId === targetPair.id) {
    throw new Error('A pair cannot vouch for itself.');
  }
  const voucherPair = localPairs.find((p) => p.id === parsed.voucherPairId);
  if (!voucherPair) {
    throw new Error('This vouch came from a pairing not saved on this phone.');
  }
  if (voucherPair.trust !== 'in-person') {
    throw new Error(`${voucherPair.name} was not paired in person on this phone, so they cannot vouch.`);
  }
  if (parsed.issuedAt > nowSeconds + MAX_FUTURE_SKEW_SECONDS) {
    throw new Error('This vouch code has a time in the future. Check the clocks on both phones.');
  }
  if (nowSeconds - parsed.issuedAt > MAX_AGE_SECONDS) {
    throw new Error('This vouch code is more than 7 days old. Ask for a fresh one.');
  }
  const incomingDir = voucherPair.role === 'a' ? 'b2a' : 'a2b';
  const key = await vouchKey(voucherPair.secret, incomingDir);
  const expected = await vouchTag(key, voucherPair.id, targetPair.id, parsed.issuedAt, targetPair.role);
  if (!equalBytes(expected, parsed.tag)) {
    throw new Error(`This vouch code does not match your in-person pairing with ${voucherPair.name}. If you refreshed codes recently, ask for a new vouch.`);
  }
  return { voucherPair, issuedAt: parsed.issuedAt };
}
