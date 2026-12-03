/**
 * Connects durable local alert mailboxes to a disabled provider adapter.
 * Performs no network calls itself, grants no consent and never retries automatically.
 */
import { storeIncomingAlert } from './alert-inbox.js';
import { beginOutgoingAttempt, listAlertOutbox, reconcileOutgoingAttempt } from './alert-outbox.js';
import { alertNow, readAlertChannel } from './alert-storage.js';

const REJECTABLE_MESSAGES = new Set([
  'Invalid alert encoding',
  'Invalid alert size',
  'Unsupported alert',
  'Invalid alert',
  'Invalid alert payload',
  'Alert is not current',
]);

function classifyReceiveError(error) {
  if (!error) return 'fatal';
  if (error.message === 'Alert already received') return 'duplicate';
  if (error.name === 'OperationError' || error.name === 'SyntaxError' || error.name === 'TypeError') return 'rejected';
  if (/^(Invalid signed|Signed check|Signed answer|The signed check|Unsupported signed)/.test(error.message)) return 'rejected';
  if (REJECTABLE_MESSAGES.has(error.message)) return 'rejected';
  return 'fatal';
}

function requireSignal(signal) {
  if (!signal || signal.aborted) throw new DOMException('Provider action was stopped', 'AbortError');
}

function requireProviderBinding(channel, adapter) {
  if (channel.providerBinding && Object.entries(channel.providerBinding).some(([key, value]) => adapter.binding?.[key] !== value)) {
    throw new Error('The provider does not match this saved alert route.');
  }
}

/**
 * Claim one queued outbox row as unconfirmed BEFORE calling adapter.publish().
 * Any publish error, lost reply, abort or stop leaves the row unconfirmed (no auto-retry).
 */
export async function dispatchOutgoingAlert(handle, id, adapter, { signal, now = alertNow } = {}) {
  requireSignal(signal);
  if (!adapter || typeof adapter.publish !== 'function') throw new Error('Unsupported alert adapter');
  requireProviderBinding(await readAlertChannel(handle, now), adapter);
  const claimed = await beginOutgoingAttempt(handle, id, { now });
  if (!claimed) return null;
  signal.throwIfAborted();
  const receipt = await adapter.publish(claimed, { signal });
  signal.throwIfAborted();
  if (!receipt || receipt.outcome !== 'delivered' || typeof receipt.receiptId !== 'string') {
    throw new Error('Provider receipt was not confirmed');
  }
  const saved = await reconcileOutgoingAttempt(handle, id, claimed.attempt, receipt, { now });
  return Object.freeze({ outcome: saved ? 'delivered' : 'stale', receiptId: receipt.receiptId, attempt: claimed.attempt });
}

/**
 * Explicitly reconcile one unconfirmed outbox row by adapter readback.
 * Unknown readback leaves the row unconfirmed; SubEtha never reports safe absence.
 */
export async function reconcileOutgoingAlert(handle, id, adapter, { signal, now = alertNow } = {}) {
  requireSignal(signal);
  if (!adapter || typeof adapter.reconcile !== 'function') throw new Error('Unsupported alert adapter');
  requireProviderBinding(await readAlertChannel(handle, now), adapter);
  const rows = await listAlertOutbox({ now });
  const row = rows.find((item) => item.id === id && item.channel === handle.id);
  if (!row) throw new Error('No outgoing alert matches this request');
  if (row.state === 'delivered') {
    return Object.freeze({ outcome: 'delivered', receiptId: row.receiptId, attempt: row.attempt, alreadyConfirmed: true });
  }
  if (row.state !== 'unconfirmed' || typeof row.attempt !== 'string') {
    throw new Error('This outgoing alert cannot be reconciled');
  }
  const result = await adapter.reconcile(row, { signal });
  signal.throwIfAborted();
  if (result?.outcome === 'unknown') return Object.freeze({ outcome: 'unknown', attempt: row.attempt });
  if (result?.outcome !== 'delivered' || typeof result.receiptId !== 'string') {
    throw new Error('Unexpected provider reconciliation result');
  }
  const saved = await reconcileOutgoingAttempt(handle, id, row.attempt, result, { now });
  return Object.freeze({ outcome: saved ? 'delivered' : 'stale', receiptId: result.receiptId, attempt: row.attempt });
}

/**
 * Poll bounded candidate envelopes from an adapter and commit valid alerts into the durable inbox.
 * Replayed, wrong-key, expired or malformed envelopes are skipped; fatal storage, clock,
 * capacity, abort and channel errors fail closed immediately.
 */
export async function receiveIncomingAlerts(handle, secret, adapter, { signal, now = alertNow } = {}) {
  requireSignal(signal);
  if (!adapter || typeof adapter.poll !== 'function') throw new Error('Unsupported alert adapter');
  requireProviderBinding(await readAlertChannel(handle, now), adapter);
  const messages = await adapter.poll({ signal });
  signal.throwIfAborted();
  const received = [];
  let duplicates = 0;
  let rejected = 0;
  for (const item of messages) {
    signal.throwIfAborted();
    try {
      const stored = await storeIncomingAlert(handle, secret, item.envelope, { now, signal });
      received.push(Object.freeze({ id: stored.id, event: stored.event, transportId: item.id ?? null }));
    } catch (error) {
      const kind = classifyReceiveError(error);
      if (kind === 'duplicate') { duplicates += 1; continue; }
      if (kind === 'rejected') { rejected += 1; continue; }
      throw error;
    }
  }
  return Object.freeze({ received, duplicates, rejected });
}
