/** S2 per-pair encrypted alerts; draft format in spec/circle-alert-v1.md. No transport. */
import { concat, fromBase64Url, toBase64Url, u64be, utf8 } from './bytes.js';
import { DIRECTIONS } from './protocol.js';

export const ALERT_LIFETIME_SECONDS = 600;
export const ALERT_CLOCK_SKEW_SECONDS = 30;
export const ALERT_REASONS = Object.freeze(['asked-to-wait', 'check-failed']);
const TYPE = 'p2pmfa-circle-alert';
const PLAIN_BYTES = 256;
const MAX_ENVELOPE_BYTES = 1024;

function decode(text, size) {
  if (typeof text !== 'string') throw new Error('Invalid alert encoding');
  const bytes = fromBase64Url(text);
  if (bytes.length !== size || toBase64Url(bytes) !== text) throw new Error('Invalid alert encoding');
  return bytes;
}

function contextBytes({ pairId, epoch, direction }) {
  if (!(pairId instanceof Uint8Array) || pairId.length !== 16 || !DIRECTIONS.includes(direction)) throw new Error('Invalid pair context');
  return concat(utf8('p2pmfa-circle-alert-v1'), pairId, u64be(epoch), Uint8Array.of(DIRECTIONS.indexOf(direction)));
}

function keyFor(secret, context, salt) {
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: context }, secret,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function validate(event, now) {
  if (!Array.isArray(event) || event.length !== 6 || event[0] !== 'slow-down' ||
      !Number.isSafeInteger(event[2]) || event[2] < 0 || !Number.isSafeInteger(event[3]) ||
      event[3] <= event[2] || event[3] - event[2] > ALERT_LIFETIME_SECONDS ||
      !ALERT_REASONS.includes(event[4]) || typeof event[5] !== 'boolean') throw new Error('Invalid alert');
  decode(event[1], 16);
  if (!Number.isSafeInteger(now) || now < 0 || event[2] > now + ALERT_CLOCK_SKEW_SECONDS || event[3] <= now) throw new Error('Alert is not current');
  return { id: event[1], created: event[2], expires: event[3], reason: event[4], practice: event[5] };
}

/** Encrypt separately for each consenting pair. Never send the pair secret to a provider. */
export async function sealCircleAlert(secret, context, { created, expires, reason, practice }) {
  const additionalData = contextBytes(context);
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const event = ['slow-down', toBase64Url(crypto.getRandomValues(new Uint8Array(16))), created, expires, reason, practice];
  validate(event, created);
  const plain = utf8(JSON.stringify(event).padEnd(PLAIN_BYTES, ' '));
  if (plain.length !== PLAIN_BYTES) throw new Error('Invalid alert size');
  try {
    const key = await keyFor(secret, additionalData, salt);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData, tagLength: 128 }, key, plain);
    return JSON.stringify({ type: TYPE, version: 1, salt: toBase64Url(salt), iv: toBase64Url(iv), ciphertext: toBase64Url(new Uint8Array(ciphertext)) });
  } finally { plain.fill(0); }
}

/**
 * Authenticate before claiming the id. claim must atomically persist a new id and return true,
 * or return false for duplicates. Storage failure rejects receipt. Never display before return.
 */
export async function receiveCircleAlert(secret, context, text, { claim, now = () => Math.floor(Date.now() / 1000) }) {
  const additionalData = contextBytes(context);
  // Snapshot context before any await; callers cannot switch the replay namespace mid-decrypt.
  const namespace = toBase64Url(additionalData);
  if (typeof claim !== 'function' || typeof now !== 'function') throw new Error('Alert receipt needs replay storage and a clock');
  if (typeof text !== 'string' || text.length > MAX_ENVELOPE_BYTES || utf8(text).length > MAX_ENVELOPE_BYTES) throw new Error('Invalid alert size');
  const envelope = JSON.parse(text);
  if (!envelope || Array.isArray(envelope) || Object.keys(envelope).sort().join(',') !== 'ciphertext,iv,salt,type,version' ||
      envelope.type !== TYPE || envelope.version !== 1) throw new Error('Unsupported alert');
  const salt = decode(envelope.salt, 32), iv = decode(envelope.iv, 12), ciphertext = decode(envelope.ciphertext, PLAIN_BYTES + 16);
  const key = await keyFor(secret, additionalData, salt);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData, tagLength: 128 }, key, ciphertext));
  try {
    const event = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain));
    const result = validate(event, now());
    // Canonical payload and space-only padding prevent implementation-dependent parsing.
    if (utf8(JSON.stringify(event).padEnd(PLAIN_BYTES, ' ')).some((byte, i) => byte !== plain[i])) throw new Error('Invalid alert payload');
    if (await claim(`${namespace}:${result.id}`, result.expires) !== true) throw new Error('Alert already received');
    validate(event, now());
    return result;
  } finally { plain.fill(0); }
}
