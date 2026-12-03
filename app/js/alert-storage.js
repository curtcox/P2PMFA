/** Durable local mailbox primitives. They grant no consent and perform no network actions. */
import { openDatabase } from './store.js';
import { fromHex, toHex } from './core/bytes.js';
import { DIRECTIONS } from './core/protocol.js';
import { sharing } from './sharing.js';
import { subscriptionBinding } from './providers/subetha-setup.js';

export const ALERT_INBOX_LIMIT = 100;
export const ALERT_REPLAY_LIMIT = 1000;
export const ALERT_CHANNEL_LIMIT = 32;
export const ALERT_OUTBOX_LIMIT = 100;
export const alertNow = () => Math.floor(Date.now() / 1000);
const STORES = ['pairs', 'alertChannels', 'alertInbox', 'alertReplay', 'alertOutbox', 'alertMeta', 'presence'];

/** Synchronous transforms only: crypto and transports must finish outside the transaction. */
export async function alertTransaction(work, now = alertNow) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite', { durability: 'strict' });
    const tables = {}, stores = Object.fromEntries(STORES.map(name => [name, tx.objectStore(name)]));
    let remaining = STORES.length, result, failure;
    const fail = error => { failure = error; tx.abort(); };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || tx.error || new Error('Alert storage transaction aborted'));
    tx.onerror = () => { failure ||= tx.error; };
    for (const name of STORES) {
      const request = stores[name].getAll();
      request.onsuccess = () => {
        tables[name] = new Map(request.result.map(row => [row.id, row]));
        if (--remaining) return;
        try {
          const time = now();
          if (!Number.isSafeInteger(time) || time < 0 || time < (tables.alertMeta.get('clock')?.at ?? 0)) throw new Error('The device clock moved back. Check the time before using alerts.');
          const put = (name, row) => { stores[name].put(row); tables[name].set(row.id, row); };
          const remove = (name, id) => { stores[name].delete(id); tables[name].delete(id); };
          put('alertMeta', { id: 'clock', at: time });
          for (const row of tables.presence.values()) if (row.expires <= time && ['pending', 'waiting'].includes(row.state)) put('presence', { ...row, state: 'no-answer' });
          const consent = sharing.state();
          for (const row of tables.alertChannels.values()) {
            if (!row.revoked && (!consent.saved || row.sharingRevision !== consent.revision)) put('alertChannels', { ...row, revoked: true });
          }
          for (const name of ['alertInbox', 'alertReplay']) {
            for (const row of tables[name].values()) if (row.expires <= time) remove(name, row.id);
          }
          for (const row of tables.alertOutbox.values()) {
            if (tables.alertChannels.get(row.channel)?.revoked && ['queued', 'unconfirmed'].includes(row.state)) {
              put('alertOutbox', { ...row, cancelled: true, state: row.state === 'queued' ? 'cancelled' : 'unconfirmed' });
            } else if (row.state === 'queued' && row.expires <= time) put('alertOutbox', { ...row, state: 'expired' });
          }
          result = work({ tables, put, remove, time });
          if (result?.then) throw new Error('Alert transaction callbacks must be synchronous');
        } catch (error) { fail(error); }
      };
    }
  });
}

export function requireChannel(state, handle, { localRead = false } = {}) {
  const row = state.tables.alertChannels.get(handle?.id);
  if (!row || row.generation !== handle.generation) throw new Error('This alert channel is closed. Set it up again.');
  const pair = state.tables.pairs.get(row.pairId);
  if (!pair || (pair.epoch ?? 0) !== row.epoch) throw new Error('This pair changed. Set this alert channel up again.');
  if (row.revoked && !localRead) throw new Error('Sharing settings changed. Set this alert channel up again.');
  return row;
}

export const channelContext = row => ({ pairId: fromHex(row.pairId), epoch: row.epoch, direction: row.direction });

/** Local binding only. A future setup must bind it to a verified subscription and consent. */
export function createAlertChannel({ pairId, epoch, direction }, { now = alertNow, providerBinding = null } = {}) {
  providerBinding = providerBinding === null ? null : subscriptionBinding(providerBinding);
  if (!(pairId instanceof Uint8Array) || pairId.length !== 16 || !Number.isSafeInteger(epoch) || epoch < 0 || !DIRECTIONS.includes(direction)) throw new Error('Invalid pair context');
  const binding = { pairId: toHex(pairId), epoch, direction };
  const consent = sharing.state();
  if (!consent.saved) throw new Error('Sharing settings could not be read');
  const handle = { id: crypto.randomUUID(), generation: crypto.randomUUID() };
  return alertTransaction(state => {
    const pair = state.tables.pairs.get(binding.pairId);
    if (!pair || (pair.epoch ?? 0) !== epoch) throw new Error('The saved pair and alert epoch must match');
    if (providerBinding && direction !== (providerBinding.purpose === 'send' ? (pair.role === 'a' ? 'a2b' : 'b2a') : (pair.role === 'a' ? 'b2a' : 'a2b'))) throw new Error('The alert direction must match the saved pair role');
    if (state.tables.alertChannels.size >= ALERT_CHANNEL_LIMIT) throw new Error('Too many alert channels on this device');
    if (!sharing.state().saved || sharing.state().revision !== consent.revision) throw new Error('Sharing settings changed. Set this alert channel up again.');
    state.put('alertChannels', { ...handle, ...binding, sharingRevision: consent.revision, revoked: false, created: state.time, ...(providerBinding ? { providerBinding, verified: false } : {}) });
    return handle;
  }, now);
}

export const readAlertChannel = (handle, now = alertNow) => alertTransaction(state => requireChannel(state, handle), now);

/** A removed binding cannot be revived by late crypto or a handle from before a wipe. */
export function closeAlertChannel(handle, { now = alertNow } = {}) {
  return alertTransaction(state => {
    requireChannel(state, handle, { localRead: true });
    state.remove('alertChannels', handle.id);
    for (const row of state.tables.alertInbox.values()) if (row.channel === handle.id) state.remove('alertInbox', row.id);
    for (const row of state.tables.alertOutbox.values()) {
      if (row.channel === handle.id && ['queued', 'unconfirmed'].includes(row.state)) {
        state.put('alertOutbox', { ...row, cancelled: true, state: row.state === 'queued' ? 'cancelled' : 'unconfirmed' });
      }
    }
    // Keep replay markers until expiry, including across a new binding for the same pair.
  }, now);
}

/** A setup result cannot switch a channel's topic, pair, direction or consent revision. */
export function verifyAlertChannel(handle, proof, { now = alertNow, signal } = {}) {
  return alertTransaction(state => {
    signal?.throwIfAborted();
    const channel = requireChannel(state, handle);
    if (!channel.providerBinding) throw new Error('This alert channel has no provider binding');
    const row = channel.providerBinding.purpose === 'send'
      ? [...state.tables.alertOutbox.values()].find(item => item.channel === handle.id && item.practice === true &&
          item.state === 'delivered' && item.receiptId === proof?.receiptId && item.protocol !== 'presence')
      : state.tables.alertInbox.get(proof?.inboxId);
    if (!row || row.channel !== handle.id || row.expires <= state.time) throw new Error('A current stored practice receipt is required.');
    state.put('alertChannels', { ...channel, verified: true, verification: {
      at: state.time, receipt: channel.providerBinding.purpose === 'send' ? row.receiptId : row.id,
    } });
  }, now);
}

export function listProviderAlertChannels(pairId, { now = alertNow } = {}) {
  return alertTransaction(state => [...state.tables.alertChannels.values()].filter(row =>
    row.pairId === pairId && row.providerBinding && (state.tables.pairs.get(pairId)?.epoch ?? 0) === row.epoch), now);
}

export const readLocalAlertChannel = (handle) => alertTransaction(state => requireChannel(state, handle, { localRead: true }));

export const allProviderAlertChannels = () => alertTransaction(state => [...state.tables.alertChannels.values()].filter(row => row.providerBinding && !row.revoked));
