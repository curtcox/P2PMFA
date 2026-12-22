/** Local receiving inbox access. No provider, consent grant, acknowledgement or retry. */
import { alertNow, alertTransaction, requireChannel } from './alert-storage.js';
import { openInboxAlert } from './alert-inbox.js';
import { incoming } from './core/protocol.js';

function receiving(state, handle) {
  const channel = requireChannel(state, handle, { localRead: true });
  const pair = state.tables.pairs.get(channel.pairId);
  if (!pair?.secret || !['a', 'b'].includes(pair.role) || channel.providerBinding?.purpose !== 'receive' ||
      channel.direction !== incoming(pair)) throw new Error('Choose a saved receiving route for this person.');
  return { channel, pair };
}

function saved(state, handle, id) {
  const context = receiving(state, handle), row = state.tables.alertInbox.get(id);
  if (!row || row.channel !== handle.id || row.expires <= state.time) throw new Error('That alert is no longer current on this device.');
  return { ...context, row };
}

/** Summaries never decrypt, mark read or return ciphertext, keys, credentials or topics. */
export function listSavedAlerts(pairId = null, { now = alertNow, signal } = {}) {
  if (pairId !== null && (typeof pairId !== 'string' || !/^[0-9a-f]{32}$/.test(pairId))) throw new Error('Invalid paired person.');
  return alertTransaction(state => {
    signal?.throwIfAborted();
    const rows = [];
    for (const row of state.tables.alertInbox.values()) {
      const channel = state.tables.alertChannels.get(row.channel);
      if (!channel || pairId !== null && channel.pairId !== pairId) continue;
      try { receiving(state, channel); } catch { continue; }
      rows.push({ id: row.id, handle: { id: channel.id, generation: channel.generation }, pairId: channel.pairId,
        received: row.received, expires: row.expires, read: row.read === true });
    }
    return rows.sort((a, b) => Number(a.read) - Number(b.read) || b.received - a.received || a.id.localeCompare(b.id));
  }, now);
}

/** Authenticate first; commit a local read mark only while that same item is still current. */
export async function openSavedAlert(handle, id, { signal, now = alertNow }) {
  handle = { ...handle }; signal.throwIfAborted();
  const before = await alertTransaction(state => { signal.throwIfAborted(); return saved(state, handle, id); }, now);
  const event = await openInboxAlert(handle, id, before.pair.secret, { now });
  await alertTransaction(state => {
    signal.throwIfAborted();
    const current = saved(state, handle, id);
    if (current.row.envelope !== before.row.envelope || current.row.expires !== event.expires ||
        event.phase && current.pair.presence?.binding !== before.pair.presence?.binding) throw new Error('This saved alert changed. Open it again.');
    state.put('alertInbox', { ...current.row, read: true });
  }, now);
  signal.throwIfAborted();
  if (event.expires <= now()) throw new Error('That alert is no longer current on this device.');
  return event;
}

/** Dismissal removes visible ciphertext only. Live replay protection stays in place. */
export function dismissSavedAlert(handle, id, { signal, now = alertNow }) {
  handle = { ...handle };
  return alertTransaction(state => {
    signal.throwIfAborted(); saved(state, handle, id);
    state.remove('alertInbox', id);
  }, now);
}
