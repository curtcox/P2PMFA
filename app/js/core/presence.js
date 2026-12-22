/** Draft A4: independently signed, per-pair encrypted questions and answers. WebCrypto only. */
import { concat, fromBase64Url, toBase64Url, toHex, u64be, utf8 } from './bytes.js';
import { DIRECTIONS } from './protocol.js';
import { toWords } from './words.js';

export const PRESENCE_KINDS = Object.freeze(['money', 'secret', 'pickup', 'other']);
const PLAIN_SIZE = 512;
const algorithm = { name: 'ECDSA', hash: 'SHA-256' };
const nowSeconds = () => Math.floor(Date.now() / 1000);

function decode(text, length) {
  if (typeof text !== 'string') throw new Error('Invalid signed check encoding');
  const bytes = fromBase64Url(text);
  if (bytes.length !== length || toBase64Url(bytes) !== text) throw new Error('Invalid signed check encoding');
  return bytes;
}

export function presenceContext({ pairId, epoch, direction }, label = 'p2pmfa-presence-v1') {
  if (!(pairId instanceof Uint8Array) || pairId.length !== 16 || !Number.isSafeInteger(epoch) || epoch < 0 || !DIRECTIONS.includes(direction)) throw new Error('Invalid pair context');
  return concat(utf8(label), pairId, u64be(epoch), Uint8Array.of(DIRECTIONS.indexOf(direction)));
}

export const newPresenceKey = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
export const exportPresenceKey = async key => toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', key)));
export const importPresenceKey = text => crypto.subtle.importKey('raw', decode(text, 65), { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);

function offerKey(secret, context) {
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: presenceContext(context, 'p2pmfa-presence-key-v1') },
    secret, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign', 'verify']);
}

/** Public signing key plus a pair-authenticated MAC; no private signing key is exchanged. */
export async function makePresenceOffer(secret, context, publicKey) {
  const raw = decode(await exportPresenceKey(publicKey), 65);
  const tag = new Uint8Array(await crypto.subtle.sign('HMAC', await offerKey(secret, context), raw));
  return `P2PMFA-A4KEY1.${toBase64Url(utf8(JSON.stringify([toHex(context.pairId), context.epoch, context.direction, toBase64Url(raw), toBase64Url(tag)])))}`;
}

export async function readPresenceOffer(secret, context, text) {
  if (typeof text !== 'string' || text.length > 600 || !text.startsWith('P2PMFA-A4KEY1.')) throw new Error('Invalid signing key offer');
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(text.slice('P2PMFA-A4KEY1.'.length))));
  if (!Array.isArray(value) || value.length !== 5 || value[0] !== toHex(context.pairId) || value[1] !== context.epoch || value[2] !== context.direction ||
      !await crypto.subtle.verify('HMAC', await offerKey(secret, context), decode(value[4], 32), decode(value[3], 65))) throw new Error('This signing key does not match this pair');
  return { key: await importPresenceKey(value[3]), raw: value[3] };
}

export async function presenceConfirmation({ pairId, epoch }, publicA, publicB) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', concat(utf8('p2pmfa-presence-confirm-v1'), pairId, u64be(epoch), decode(publicA, 65), decode(publicB, 65))));
  return toWords(hash.slice(0, 3));
}

function arrayFor(e) { return [e.phase, e.id, e.created, e.expires, e.kind, e.decision ?? null, e.requestId ?? null, e.requestDigest ?? null, e.practice]; }
function validate(e, now) {
  if (!e || !['question', 'answer'].includes(e.phase) || !PRESENCE_KINDS.includes(e.kind) || typeof e.practice !== 'boolean' ||
      !Number.isSafeInteger(e.created) || e.created < 0 || !Number.isSafeInteger(e.expires) || e.expires <= e.created || e.expires > e.created + 120) throw new Error('Invalid signed check');
  decode(e.id, 16);
  if (e.phase === 'question') {
    if (e.decision != null || e.requestId != null || e.requestDigest != null) throw new Error('Invalid signed question');
  } else {
    if (!['yes', 'not-me'].includes(e.decision)) throw new Error('Invalid signed answer');
    decode(e.requestId, 16); decode(e.requestDigest, 32);
  }
  if (!Number.isSafeInteger(now) || e.created > now + 30 || e.expires <= now) throw new Error('Signed check is not current');
  return e;
}

export function newPresenceQuestion({ kind, practice = false, created = nowSeconds(), expires = created + 120 }) {
  return validate({ phase: 'question', id: toBase64Url(crypto.getRandomValues(new Uint8Array(16))), created, expires, kind, practice }, created);
}

export async function presenceDigest(context, event) {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', concat(presenceContext(context), utf8(JSON.stringify(arrayFor(event)))))));
}

function encryptionKey(secret, salt, context) {
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: context }, secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function sealPresence(secret, signingKey, context, event) {
  validate(event, event.created);
  const plain = utf8(JSON.stringify(arrayFor(event)).padEnd(PLAIN_SIZE, ' '));
  if (plain.length !== PLAIN_SIZE) throw new Error('Invalid signed check size');
  const aad = presenceContext(context), salt = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
  const signature = new Uint8Array(await crypto.subtle.sign(algorithm, signingKey, concat(aad, plain)));
  if (signature.length !== 64) throw new Error('Invalid signing algorithm');
  const signed = concat(plain, signature);
  try {
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, await encryptionKey(secret, salt, aad), signed));
    return JSON.stringify({ type: 'p2pmfa-presence', version: 1, salt: toBase64Url(salt), iv: toBase64Url(iv), ciphertext: toBase64Url(ciphertext) });
  } finally { plain.fill(0); signed.fill(0); }
}

/** claim runs only after decryption, canonical parsing and verification with the PINNED peer key. */
export async function receivePresence(secret, peerKey, context, text, { claim, now = nowSeconds }) {
  if (typeof claim !== 'function' || typeof text !== 'string' || utf8(text).length > 1024) throw new Error('Invalid signed check size');
  const value = JSON.parse(text);
  if (!value || Object.keys(value).sort().join(',') !== 'ciphertext,iv,salt,type,version' || value.type !== 'p2pmfa-presence' || value.version !== 1) throw new Error('Unsupported signed check');
  const aad = presenceContext(context), iv = decode(value.iv, 12), salt = decode(value.salt, 32);
  const signed = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, await encryptionKey(secret, salt, aad), decode(value.ciphertext, 592)));
  try {
    const plain = signed.slice(0, PLAIN_SIZE), signature = signed.slice(PLAIN_SIZE);
    const values = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain));
    if (!Array.isArray(values) || values.length !== 9) throw new Error('Invalid signed check');
    const event = validate(Object.fromEntries(['phase', 'id', 'created', 'expires', 'kind', 'decision', 'requestId', 'requestDigest', 'practice'].map((key, i) => [key, values[i]])), now());
    if (utf8(JSON.stringify(arrayFor(event)).padEnd(PLAIN_SIZE, ' ')).some((byte, i) => byte !== plain[i]) ||
        !await crypto.subtle.verify(algorithm, peerKey, signature, concat(aad, plain))) throw new Error('The signed check could not be verified');
    const result = { ...event, ...(event.phase === 'question' ? { digest: await presenceDigest(context, event) } : {}) };
    if (await claim(`${toBase64Url(aad)}:${event.id}`, event.expires, result) !== true) throw new Error('Signed check already received or refused');
    validate(event, now()); return result;
  } finally { signed.fill(0); }
}
