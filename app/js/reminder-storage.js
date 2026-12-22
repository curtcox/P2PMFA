/** Durable reminder intents. No credentials, automatic dispatch or automatic retries. */
import { openDatabase } from './store.js';
import { FEATURES } from './disclosures.js';
import { sharing } from './sharing.js';
import { sealCircleAlert } from './core/circle-alert.js';
import { channelContext } from './alert-storage.js';
import { publicationFor } from './providers/subetha.js';
import { verifyReminderProgress } from './providers/cronly.js';

const KEY = 'cronly-reminders-v1', LIMIT = 50;
const terminal = ['cancelled', 'refused', 'dispatched'];
function consent(revision) {
  const state = sharing.state();
  if (!state.saved || state.revision !== revision || sharing.mode(FEATURES.reminders, state) !== 'own-account') throw new Error('Sharing changed. Reopen reminders and read the details again.');
}
export async function reminderTransaction(work) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['settings', 'pairs', 'alertChannels'], 'readwrite', { durability: 'strict' });
    const requests = [tx.objectStore('settings').get(KEY), tx.objectStore('pairs').getAll(), tx.objectStore('alertChannels').getAll()];
    let remaining = requests.length, result, failure;
    for (const req of requests) req.onsuccess = () => {
      if (--remaining) return;
      try {
        const saved = requests[0].result || { rows: [], clock: 0 }, now = Date.now();
        if (!Number.isSafeInteger(now) || now < saved.clock) throw new Error('The device clock moved back. Check its time before using reminders.');
        saved.clock = now;
        result = work({ rows: saved.rows, now, pairs: requests[1].result, channels: requests[2].result });
        if (result?.then) throw new Error('Reminder transactions must be synchronous');
        tx.objectStore('settings').put(saved, KEY);
      } catch (error) { failure = error; tx.abort(); }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || tx.error || new Error('Reminder could not be saved.'));
    tx.onerror = () => { failure ||= tx.error; };
  });
}
function route(state, handle) {
  const channel = state.channels.find(row => row.id === handle?.id && row.generation === handle.generation);
  const pair = state.pairs.find(row => row.id === channel?.pairId);
  if (!channel || channel.revoked || !channel.verified || channel.providerBinding?.purpose !== 'send' ||
      channel.sharingRevision !== sharing.state().revision || !pair?.secret || (pair.epoch ?? 0) !== channel.epoch) {
    throw new Error('Choose a current, verified sending route. Set alerts up together first.');
  }
  return { channel, pair };
}
const find = (state, id) => {
  const row = state.rows.find(item => item.id === id);
  if (!row) throw new Error('This saved reminder is no longer available.');
  return row;
};
export const listReminders = () => reminderTransaction(state => [...state.rows].sort((a, b) => b.created - a.created));

export async function prepareReminder(handle, job, account, at, { revision, signal }) {
  handle = { ...handle };
  const before = await reminderTransaction(state => {
    signal.throwIfAborted(); consent(revision);
    const atMs = Date.parse(at);
    if (!Number.isSafeInteger(atMs) || atMs % 1000 || atMs < state.now + 30000 || atMs > state.now + 30 * 86400000) throw new Error('Choose a time at least half a minute ahead and within thirty days.');
    return { ...route(state, handle), atMs };
  });
  const operationId = crypto.randomUUID(), created = before.atMs / 1000;
  const envelope = await sealCircleAlert(before.pair.secret, channelContext(before.channel),
    { created, expires: created + 600, reason: 'asked-to-wait', practice: true });
  const publication = await publicationFor({ operationId, queued: created, expires: created + 600, envelope }, before.channel.providerBinding);
  return reminderTransaction(state => {
    signal.throwIfAborted(); consent(revision); route(state, handle);
    if (state.rows.length >= LIMIT) {
      const remove = state.rows.findIndex(row => terminal.includes(row.state) || row.state === 'prepared');
      if (remove < 0) throw new Error('Check or cancel saved reminders before adding another.');
      state.rows.splice(remove, 1);
    }
    const row = { id: operationId, operationId, job, account, at: new Date(before.atMs).toISOString(),
      input: { subetha_message: JSON.stringify(publication) }, handle, pairId: before.channel.pairId, epoch: before.channel.epoch,
      revision, created: state.now, state: 'prepared', quote: null, fence: null, onceId: null };
    state.rows.push(row); return row;
  });
}
export function saveReminderQuote(id, quote, { revision, signal }) {
  return reminderTransaction(state => {
    signal.throwIfAborted(); consent(revision);
    const row = find(state, id);
    if (row.state !== 'prepared' || row.revision !== revision) throw new Error('Prepare this reminder again.');
    route(state, row.handle);
    Object.assign(row, { quote: { ...quote }, quoted: state.now, definitionHash: quote.definitionHash, executionLimitMicrodollars: quote.executionQuoteMicrodollars });
    return row;
  });
}
export function claimReminder(id, action, account, job, { revision, signal }) {
  return reminderTransaction(state => {
    signal.throwIfAborted(); consent(revision);
    const row = find(state, id);
    if (row.account !== account || row.job !== job) throw new Error('Sign in to the saved reminder’s Cronly account and job.');
    if (!['schedule', 'check', 'cancel'].includes(action)) throw new Error('Invalid reminder action.');
    if (action === 'schedule') {
      if (row.state !== 'prepared' || !row.quote || row.revision !== revision || state.now - row.quoted > 300000 || Date.parse(row.at) <= state.now) throw new Error('This reminder cannot be sent again. Check its saved status or prepare a fresh reminder.');
      route(state, row.handle);
    } else if (!row.quote || action === 'cancel' && !row.onceId) throw new Error('Find the saved service receipt before cancelling.');
    // Older ledgers saved a verified state directly. Preserve it before marking the
    // next request uncertain, and retain it through reloads, failed and missing reads.
    if (!row.receiptState && row.onceId && ['scheduled', 'dispatching', ...terminal, 'needs_attention'].includes(row.state)) row.receiptState = row.state;
    row.fence = crypto.randomUUID();
    row.state = action === 'cancel' ? 'cancelling' : 'unconfirmed';
    return { ...row };
  });
}
export function finishReminder(id, fence, result, { revision, signal }) {
  return reminderTransaction(state => {
    signal.throwIfAborted(); consent(revision);
    const row = find(state, id);
    if (row.fence !== fence) throw new Error('A newer reminder check replaced this result. Check its status again.');
    const status = result.outcome === 'found' ? result.state : result.outcome;
    if (status !== 'unknown' && !['scheduled', 'dispatching', ...terminal, 'needs_attention'].includes(status)) throw new Error('Invalid reminder receipt.');
    if (status !== 'unknown') {
      if (typeof result.onceId !== 'string' || !result.onceId || row.onceId && result.onceId !== row.onceId) throw new Error('Cronly receipt does not match this saved reminder.');
      verifyReminderProgress({ state: row.receiptState, runId: row.runId }, { state: status, runId: result.runId ?? null });
      Object.assign(row, { receiptState: status, onceId: result.onceId, runId: result.runId ?? null });
    }
    Object.assign(row, { state: status === 'unknown' ? 'unconfirmed' : status, checked: state.now });
    return row;
  });
}

function receiptRoute(state, row, handle, revision) {
  const { channel } = route(state, handle);
  if (row.revision !== revision || row.handle.id !== handle.id || row.handle.generation !== handle.generation ||
      row.pairId !== channel.pairId || row.epoch !== channel.epoch || row.state === 'prepared' || !row.quote) {
    throw new Error('Choose this reminder’s original verified sending route.');
  }
}

export function claimReminderReceipt(id, handle, { revision, signal }) {
  handle = { ...handle };
  return reminderTransaction(state => {
    signal.throwIfAborted(); consent(revision);
    const row = find(state, id); receiptRoute(state, row, handle, revision);
    row.storageFence = crypto.randomUUID(); row.storageCheckState = 'unconfirmed';
    return row;
  });
}

export function finishReminderReceipt(id, fence, result, { revision, signal }) {
  return reminderTransaction(state => {
    signal.throwIfAborted(); consent(revision);
    const row = find(state, id); receiptRoute(state, row, row.handle, revision);
    if (typeof fence !== 'string' || row.storageFence !== fence) throw new Error('A newer storage check replaced this result. Check again.');
    if (result?.outcome === 'delivered') {
      const expected = JSON.parse(row.input.subetha_message).id;
      if (typeof result.receiptId !== 'string' || !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(result.receiptId) || result.receiptId !== expected ||
          row.storageReceiptId && result.receiptId !== row.storageReceiptId) throw new Error('The reminder storage receipt does not match.');
      row.storageReceiptId = result.receiptId; row.storageConfirmedAt = state.now;
    } else if (result?.outcome !== 'unknown') throw new Error('Invalid reminder storage result.');
    row.storageCheckState = result.outcome === 'delivered' ? 'stored' : 'unconfirmed';
    row.storageCheckedAt = state.now; row.storageFence = null;
    return row;
  });
}
