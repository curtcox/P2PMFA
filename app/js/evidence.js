/** Local response-note encryption. Format: spec/evidence-v1.md. No pair keys are used. */
import { fromBase64Url, toBase64Url, utf8 } from './core/bytes.js';

export const MAX_NOTE_BYTES = 1024 * 1024;
export const MAX_BUNDLE_BYTES = 2 * MAX_NOTE_BYTES;
export const MAX_KEY_BYTES = 256;
const AAD = utf8('p2pmfa-response-evidence-v1');

function parse(text, limit, fields) {
  if (typeof text !== 'string' || text.length > limit || utf8(text).length > limit) throw new Error('File too large');
  const value = JSON.parse(text);
  if (!value || Array.isArray(value) || typeof value !== 'object' ||
      Object.keys(value).sort().join(',') !== [...fields].sort().join(',')) throw new Error('Invalid file');
  return value;
}

function decode(text, size) {
  if (typeof text !== 'string') throw new Error('Invalid encoding');
  const bytes = fromBase64Url(text);
  if (toBase64Url(bytes) !== text || (size !== undefined && bytes.length !== size)) throw new Error('Invalid encoding');
  return bytes;
}

/** Returns two JSON files. Keep the key file apart from the encrypted bundle. */
export async function sealEvidence(text) {
  if (typeof text !== 'string' || text.length > MAX_NOTE_BYTES) throw new Error('Notes too large');
  const plain = utf8(text);
  if (plain.length > MAX_NOTE_BYTES) throw new Error('Notes too large');
  const rawKey = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  try {
    const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt']);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD, tagLength: 128 }, key, plain);
    return {
      bundle: JSON.stringify({ type: 'p2pmfa-response-evidence', version: 1, alg: 'A256GCM', iv: toBase64Url(iv), ciphertext: toBase64Url(new Uint8Array(ciphertext)) }),
      keyFile: JSON.stringify({ type: 'p2pmfa-response-key', version: 1, key: toBase64Url(rawKey) }),
    };
  } finally {
    rawKey.fill(0);
    plain.fill(0);
  }
}

/** Validate the encrypted-file shape without opening or changing its exact bytes. */
export function parseEvidenceBundle(bundleText) {
  const bundle = parse(bundleText, MAX_BUNDLE_BYTES, ['type', 'version', 'alg', 'iv', 'ciphertext']);
  if (bundle.type !== 'p2pmfa-response-evidence' || bundle.version !== 1 || bundle.alg !== 'A256GCM') throw new Error('Unsupported file');
  const iv = decode(bundle.iv, 12), ciphertext = decode(bundle.ciphertext);
  if (ciphertext.length < 16 || ciphertext.length > MAX_NOTE_BYTES + 16) throw new Error('Invalid file size');
  return { iv, ciphertext };
}

/** Authentication must succeed before any notes are returned. Nothing is stored. */
export async function openEvidence(bundleText, keyText) {
  const { iv, ciphertext } = parseEvidenceBundle(bundleText);
  const keyFile = parse(keyText, MAX_KEY_BYTES, ['type', 'version', 'key']);
  if (keyFile.type !== 'p2pmfa-response-key' || keyFile.version !== 1) throw new Error('Unsupported file');
  const rawKey = decode(keyFile.key, 32);
  let plain;
  try {
    const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: AAD, tagLength: 128 }, key, ciphertext));
    return new TextDecoder('utf-8', { fatal: true }).decode(plain);
  } finally {
    rawKey.fill(0);
    plain?.fill(0);
  }
}
