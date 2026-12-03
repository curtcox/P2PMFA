/** Reconstruct the exact saved Cronly publication. This never publishes or schedules. */
import { publicationFor } from './subetha.js';

export async function reminderEnvelopeFor(row, binding) {
  binding = { ...binding };
  // Keep primitive bytes fixed across hashing, even if the caller edits its ledger copy.
  const operationId = row?.operationId, at = row?.at, body = row?.input?.subetha_message;
  if (typeof body !== 'string' || body.length > 2048 || typeof at !== 'string') throw new Error('Invalid saved reminder message.');
  let saved;
  try { saved = JSON.parse(body); } catch { throw new Error('Invalid saved reminder message.'); }
  const queued = Date.parse(at) / 1000;
  const outgoing = { operationId, queued, expires: queued + 600, envelope: saved?.message };
  const expected = await publicationFor(outgoing, binding);
  if (body !== JSON.stringify(expected) || JSON.parse(expected.message).type !== 'p2pmfa-circle-alert') {
    throw new Error('The saved reminder does not match this alert route.');
  }
  return Object.freeze(outgoing);
}
