/** Durable encrypted outbox. No timers, retries, credentials, consent or transports. */
import { ALERT_CLOCK_SKEW_SECONDS, sealCircleAlert } from './core/circle-alert.js';
import { toHex, utf8 } from './core/bytes.js';
import { ALERT_OUTBOX_LIMIT, alertNow, alertTransaction, channelContext, requireChannel } from './alert-storage.js';

function existing(state, handle, id, fingerprint) {
  requireChannel(state, handle);
  const row = state.tables.alertOutbox.get(id);
  if (row && row.fingerprint !== fingerprint) throw new Error('This outgoing operation already has different contents');
  return row;
}

/**
 * Callers retain one random operationId for the same intent, even after a lost queue reply.
 * Concurrent creators may encrypt twice, but only one exact envelope can commit or be used.
 */
export async function queueOutgoingAlert(handle, secret, event, { operationId, now = alertNow } = {}) {
  handle = { ...handle };
  if (typeof operationId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(operationId)) throw new Error('A stable random operation id is required');
  const payload = { created: event.created, expires: event.expires, reason: event.reason, practice: event.practice };
  const fingerprint = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(JSON.stringify([payload.created, payload.expires, payload.reason, payload.practice])))));
  const id = `${handle.id}:${operationId}`;
  const before = await alertTransaction(state => {
    const previous = existing(state, handle, id, fingerprint);
    return previous ? { previous } : { channel: requireChannel(state, handle) };
  }, now);
  if (before.previous) return before.previous;
  const envelope = await sealCircleAlert(secret, channelContext(before.channel), payload);
  return alertTransaction(state => {
    const previous = existing(state, handle, id, fingerprint);
    if (previous) return previous;
    if (payload.expires <= state.time || payload.created > state.time + ALERT_CLOCK_SKEW_SECONDS) throw new Error('Alert is not current');
    // Evict only expired terminal records. Never evict a live intent or an uncertain attempt.
    const removable = [...state.tables.alertOutbox.values()].filter(row => row.expires <= state.time && ['delivered', 'cancelled', 'expired'].includes(row.state))
      .sort((a, b) => a.expires - b.expires || a.id.localeCompare(b.id));
    while (state.tables.alertOutbox.size >= ALERT_OUTBOX_LIMIT && removable.length) state.remove('alertOutbox', removable.shift().id);
    if (state.tables.alertOutbox.size >= ALERT_OUTBOX_LIMIT) throw new Error('The alert outbox is full. Resolve its uncertain requests before adding more.');
    const row = { id, channel: handle.id, operationId, envelope, fingerprint, expires: payload.expires, queued: state.time, state: 'queued', attempt: null, cancelled: false, receiptId: null, practice: payload.practice };
    state.put('alertOutbox', row);
    return row;
  }, now);
}

export function listAlertOutbox({ now = alertNow } = {}) {
  return alertTransaction(state => [...state.tables.alertOutbox.values()].sort((a, b) => b.queued - a.queued || a.id.localeCompare(b.id)), now);
}

/**
 * Commit uncertainty BEFORE dispatch. A crash at any later point must not trigger a retry.
 * The future adapter must still use sharing.run(), recheck the binding and obey its signal.
 */
export function beginOutgoingAttempt(handle, id, { now = alertNow } = {}) {
  handle = { ...handle };
  const attempt = crypto.randomUUID();
  return alertTransaction(state => {
    const channel = requireChannel(state, handle);
    const row = state.tables.alertOutbox.get(id);
    if (!row || row.channel !== handle.id || row.state !== 'queued' || row.cancelled) return null;
    if (row.protocol === 'presence' && (state.tables.pairs.get(channel.pairId)?.presence?.binding !== row.keyBinding ||
        row.decision === 'yes' && state.tables.presence.get(row.questionId)?.state === 'not-me')) {
      state.put('alertOutbox', { ...row, state: 'cancelled', cancelled: true }); return null;
    }
    const next = { ...row, state: 'unconfirmed', attempt, started: state.time };
    state.put('alertOutbox', next);
    return next;
  }, now);
}

/**
 * Only a future service adapter's verified receipt/definitive absence may call this.
 * Timeout, stop, HTTP success alone, and local expiry are not evidence of either outcome.
 * Requeues retain the same envelope and service idempotency key (operationId).
 */
export function reconcileOutgoingAttempt(handle, id, attempt, { outcome, receiptId = null }, { now = alertNow } = {}) {
  handle = { ...handle };
  if (!['delivered', 'absent'].includes(outcome) ||
      (outcome === 'delivered' && (typeof receiptId !== 'string' || !/^[A-Za-z0-9._:-]{1,200}$/.test(receiptId))) ||
      (outcome === 'absent' && receiptId !== null)) throw new Error('A verified service outcome is required');
  return alertTransaction(state => {
    requireChannel(state, handle);
    const row = state.tables.alertOutbox.get(id);
    if (!row || row.channel !== handle.id || row.state !== 'unconfirmed' || row.attempt !== attempt) return false;
    const nextState = outcome === 'delivered' ? 'delivered' : row.cancelled ? 'cancelled' : row.expires <= state.time ? 'expired' : 'queued';
    state.put('alertOutbox', { ...row, state: nextState, receiptId, resolved: state.time });
    return true;
  }, now);
}

/** Stopping an uncertain attempt never claims that the service received nothing. */
export function cancelOutgoingAlert(handle, id, { now = alertNow } = {}) {
  handle = { ...handle };
  return alertTransaction(state => {
    requireChannel(state, handle);
    const row = state.tables.alertOutbox.get(id);
    if (!row || row.channel !== handle.id || !['queued', 'unconfirmed'].includes(row.state)) return false;
    state.put('alertOutbox', { ...row, cancelled: true, state: row.state === 'queued' ? 'cancelled' : 'unconfirmed' });
    return true;
  }, now);
}
