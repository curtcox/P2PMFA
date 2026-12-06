/** FK2 signed links (spec/link-v1.md): presence-v1 keys and protection, label p2pmfa-link-v1. WebCrypto only. */
import { concat, fromBase64Url, toBase64Url, utf8 } from './bytes.js';
import { presenceContext } from './presence.js';
import { validLinkCid } from './link-check.js';

export const LINK_PREFIX = 'P2PMFA-LINK1.';
export const LINK_TOKEN_LENGTH = 349;
export const LINK_MAX_LIFETIME = 31_622_400;
export const LINK_DEFAULT_LIFETIME = 30 * 86400;
const LABEL = 'p2pmfa-link-v1', PLAIN_SIZE = 128, RAW_SIZE = 252;
const algorithm = { name: 'ECDSA', hash: 'SHA-256' };
const fail = reason => { throw Object.assign(new Error('Could not verify this proof'), { reason }); };

const linkContext = context => presenceContext(context, LABEL);
const plainFor = (cid, issued, expires) => utf8(JSON.stringify([cid, issued, expires]).padEnd(PLAIN_SIZE, ' '));
const validTimes = (issued, expires) => Number.isSafeInteger(issued) && issued >= 0 && Number.isSafeInteger(expires) && expires > issued && expires <= issued + LINK_MAX_LIFETIME;
const encryptionKey = (secret, salt, info) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info }, secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

/** The sender's outgoing direction in `context`. Same size for every document. */
export async function sealLink(secret, signingKey, context, { cid, issued, expires = issued + LINK_DEFAULT_LIFETIME }) {
  if (!validLinkCid(cid) || !validTimes(issued, expires)) throw new Error('Use a complete document address and a lifetime of at most 366 days.');
  const aad = linkContext(context), plain = plainFor(cid, issued, expires);
  if (plain.length !== PLAIN_SIZE) throw new Error('Invalid signed-link size');
  const salt = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
  const signature = new Uint8Array(await crypto.subtle.sign(algorithm, signingKey, concat(aad, plain)));
  if (signature.length !== 64) throw new Error('Invalid signing algorithm');
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, await encryptionKey(secret, salt, aad), concat(plain, signature)));
  return LINK_PREFIX + toBase64Url(concat(salt, iv, ciphertext));
}

/** Strict token decoding before any cryptography. Throws with reason `format`. */
export function decodeLinkToken(token) {
  if (typeof token !== 'string' || token.length !== LINK_TOKEN_LENGTH || !token.startsWith(LINK_PREFIX)) fail('format');
  const body = token.slice(LINK_PREFIX.length);
  let raw;
  try { raw = fromBase64Url(body); } catch { fail('format'); }
  if (raw.length !== RAW_SIZE || toBase64Url(raw) !== body) fail('format');
  return { salt: raw.slice(0, 32), iv: raw.slice(32, 44), ciphertext: raw.slice(44) };
}

/**
 * Opens a decoded token for one pair and direction. Returns null when it was not made for this context (AES-GCM does
 * not open); throws reason `signature` when it opens but its contents or the pinned key's signature do not check.
 */
export async function openLink(secret, peerKey, context, parts) {
  const aad = linkContext(context);
  let signed;
  try { signed = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: parts.iv, additionalData: aad, tagLength: 128 }, await encryptionKey(secret, parts.salt, aad), parts.ciphertext)); }
  catch { return null; }
  const plain = signed.slice(0, PLAIN_SIZE), signature = signed.slice(PLAIN_SIZE);
  let values;
  try { values = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain)); } catch { fail('signature'); }
  if (!Array.isArray(values) || values.length !== 3 || !validLinkCid(values[0]) || !validTimes(values[1], values[2]) ||
      plainFor(...values).some((byte, i) => byte !== plain[i]) || !peerKey ||
      !await crypto.subtle.verify(algorithm, peerKey, signature, concat(aad, plain))) fail('signature');
  return { cid: values[0], issued: values[1], expires: values[2] };
}

/** `ok`, `wrong-document`, `not-yet` or `expired`, for an opened proof and the address being viewed. */
export function linkStatus(proof, cid, now) {
  if (proof.cid !== cid) return 'wrong-document';
  if (proof.issued > now + 300) return 'not-yet';
  if (now >= proof.expires) return 'expired';
  return 'ok';
}
