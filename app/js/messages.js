/**
 * Pairing message encoding (spec/protocol-v0.md §3.1): "P2PMFA0." + base64url(JSON).
 */
import { fromBase64Url, toBase64Url } from './core/bytes.js';

export const PREFIX = 'P2PMFA0.';
const MAX_NAME = 40;

const field = (obj, key, length) => {
  const bytes = fromBase64Url(String(obj[key] ?? ''));
  if (bytes.length !== length) throw new Error(`field ${key} must be ${length} bytes`);
  return bytes;
};

// eslint-disable-next-line no-control-regex -- strips control characters from names
export const cleanName = (name) => String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_NAME);

/** @param {{t: 'm1'|'m2'|'m3'} & Record<string, any>} msg */
export function encode(msg) {
  const json = {};
  if (msg.t === 'm1') Object.assign(json, { t: 'm1', c: toBase64Url(msg.commit), name: cleanName(msg.name) });
  else if (msg.t === 'm2') Object.assign(json, { t: 'm2', pub: toBase64Url(msg.pub), n: toBase64Url(msg.nonce), name: cleanName(msg.name) });
  else if (msg.t === 'm3') Object.assign(json, { t: 'm3', pub: toBase64Url(msg.pub), n: toBase64Url(msg.nonce) });
  else throw new Error('unknown message');
  return PREFIX + toBase64Url(new TextEncoder().encode(JSON.stringify(json)));
}

/**
 * Decodes and validates a message, requiring the expected type.
 * @returns {{t: string, commit?: Uint8Array, pub?: Uint8Array, nonce?: Uint8Array, name?: string}}
 */
export function decode(text, expected) {
  const trimmed = String(text).trim();
  if (!trimmed.startsWith(PREFIX)) throw new Error('This is not a P2PMFA pairing code.');
  let json;
  try {
    json = JSON.parse(new TextDecoder().decode(fromBase64Url(trimmed.slice(PREFIX.length))));
  } catch {
    throw new Error('This pairing code is damaged. Try again.');
  }
  if (json.t !== expected) throw new Error(stepError(json.t, expected));
  if (json.t === 'm1') return { t: 'm1', commit: field(json, 'c', 32), name: cleanName(json.name) };
  if (json.t === 'm2') return { t: 'm2', pub: field(json, 'pub', 32), nonce: field(json, 'n', 16), name: cleanName(json.name) };
  return { t: 'm3', pub: field(json, 'pub', 32), nonce: field(json, 'n', 16) };
}

function stepError(got, expected) {
  const steps = { m1: 'first', m2: 'second', m3: 'third' };
  return `That is the ${steps[got] || 'wrong'} code; this step needs the ${steps[expected]} one. Check you are both on the right step.`;
}
