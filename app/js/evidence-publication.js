/** Ciphertext-only publication intents. Opening keys and authenticated plaintext are never returned. */
import { openEvidence, parseEvidenceBundle } from './evidence.js';
import { toBase64Url, utf8 } from './core/bytes.js';

// The pinned DBA frame accepts at most this many request-body bytes.
export const MAX_PUBLISH_BYTES = 16384;
export async function evidenceCid(body) {
  if (typeof body !== 'string' || utf8(body).length > MAX_PUBLISH_BYTES) throw new Error('These notes are too long for online sharing here. Use the encrypted file instead.');
  parseEvidenceBundle(body);
  const bytes = utf8(body), size = new Uint8Array(6);
  new DataView(size.buffer).setUint32(2, bytes.length, false);
  return toBase64Url(size) + toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-512', bytes)));
}
export async function requireEvidenceIntent(intent) {
  if (intent?.purpose !== 'evidence' || intent.operationVersion !== 1 || !/^gate_[A-Za-z0-9]{8,64}$/.test(intent.gate) ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(intent.id) || intent.cid !== await evidenceCid(intent.body)) throw new Error('The encrypted file changed. Prepare it again.');
}
export async function newEvidencePublication(body, keyFile, gate, revision) {
  const intent = { id: crypto.randomUUID(), purpose: 'evidence', operationVersion: 1, body, gate, revision,
    cid: await evidenceCid(body), created: Date.now(), state: 'prepared' };
  // Prove that this is an authentic encrypted bundle before reserving any publication.
  // The key and the opened string stay in this local call, outside the returned intent.
  await openEvidence(body, keyFile);
  await requireEvidenceIntent(intent);
  return intent;
}
