/** Encrypted, durable inbox. No subscription, background listener or automatic UI exists. */
import { receivePairedMessage } from './paired-message.js';
import { applyPresenceIncoming } from './presence-state.js';
import { ALERT_INBOX_LIMIT, ALERT_REPLAY_LIMIT, alertNow, alertTransaction, readAlertChannel, requireChannel } from './alert-storage.js';

/** Commit ciphertext and replay marker together, after authentication and before returning. */
export async function storeIncomingAlert(handle, secret, envelope, { now = alertNow, signal } = {}) {
  handle = { ...handle };
  signal?.throwIfAborted();
  const { channel, pair } = await alertTransaction(state => { signal?.throwIfAborted(); const channel = requireChannel(state, handle); return { channel, pair: state.tables.pairs.get(channel.pairId) }; }, now);
  let storedId;
  const event = await receivePairedMessage(secret, channel, pair, envelope, { now, claim: (id, expires, authenticated) => alertTransaction(state => {
    signal?.throwIfAborted();
    requireChannel(state, handle);
    if (expires <= state.time) throw new Error('Alert is not current');
    if (state.tables.alertReplay.has(id)) return false;
    if (state.tables.alertInbox.size >= ALERT_INBOX_LIMIT || state.tables.alertReplay.size >= ALERT_REPLAY_LIMIT) throw new Error('The alert inbox is full. Nothing was received.');
    if (authenticated?.phase) {
      if (state.tables.pairs.get(channel.pairId)?.presence?.binding !== pair.presence?.binding) throw new Error('The signing setup changed. Compare the keys again.');
      applyPresenceIncoming(state, channel, authenticated);
    }
    state.put('alertReplay', { id, expires });
    state.put('alertInbox', { id, channel: handle.id, envelope, received: state.time, expires, read: false });
    storedId = id;
    return true;
  }, now) });
  // Recheck the binding after crypto/storage; a concurrent close must suppress late results.
  await readAlertChannel(handle, now);
  signal?.throwIfAborted();
  if (event.expires <= now()) throw new Error('Alert is not current');
  return { id: storedId, event };
}

export function listAlertInbox(handle, { now = alertNow } = {}) {
  return alertTransaction(state => {
    requireChannel(state, handle, { localRead: true });
    return [...state.tables.alertInbox.values()].filter(row => row.channel === handle.id).sort((a, b) => b.received - a.received || a.id.localeCompare(b.id));
  }, now);
}

/** Opening a previously committed entry does not claim it as a new delivery. */
export async function openInboxAlert(handle, id, secret, { now = alertNow } = {}) {
  handle = { ...handle };
  const saved = await alertTransaction(state => {
    const channel = requireChannel(state, handle, { localRead: true });
    const row = state.tables.alertInbox.get(id);
    if (!row || row.channel !== handle.id) throw new Error('That alert is no longer in the inbox');
    return { row, channel, pair: state.tables.pairs.get(channel.pairId) };
  }, now);
  return receivePairedMessage(secret, saved.channel, saved.pair, saved.row.envelope, { now, claim: (key, expires) => alertTransaction(state => {
    requireChannel(state, handle, { localRead: true });
    const row = state.tables.alertInbox.get(id);
    return key === id && row?.channel === handle.id && row.envelope === saved.row.envelope && row.expires === expires && state.tables.alertReplay.has(key);
  }, now) });
}

/** Deleting visible content never deletes its still-live replay marker. */
export function dismissInboxAlert(handle, id, { now = alertNow } = {}) {
  return alertTransaction(state => {
    requireChannel(state, handle, { localRead: true });
    const row = state.tables.alertInbox.get(id);
    if (row?.channel === handle.id) state.remove('alertInbox', id);
  }, now);
}

export function markInboxAlertRead(handle, id, { now = alertNow } = {}) {
  return alertTransaction(state => {
    requireChannel(state, handle, { localRead: true });
    const row = state.tables.alertInbox.get(id);
    if (!row || row.channel !== handle.id) throw new Error('That alert is no longer in the inbox');
    state.put('alertInbox', { ...row, read: true });
  }, now);
}
