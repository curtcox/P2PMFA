/**
 * Local storage for the ID app: IndexedDB in this browser only. Pair secrets are stored as
 * non-extractable CryptoKeys, which IndexedDB keeps without exposing their bytes.
 *
 * This is the only module that opens a transaction (lint). Others use storeTransaction(), or
 * tableTransaction() and ledgerTransaction() below, and name stores with STORES.
 */
const DB_NAME = 'p2pmfa';
const DB_VERSION = 5;
export const STORES = Object.freeze({
  settings: 'settings', pairs: 'pairs', history: 'history', grids: 'grids', sharing: 'sharing', presence: 'presence',
  alertChannels: 'alertChannels', alertInbox: 'alertInbox', alertReplay: 'alertReplay', alertOutbox: 'alertOutbox',
  alertMeta: 'alertMeta', alertPush: 'alertPush',
});
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    let blocked = false;
    req.onblocked = () => {
      blocked = true;
      reject(new Error('Close other P2PMFA tabs and windows, then reload this app.'));
    };
    req.onupgradeneeded = (event) => {
      const db = req.result;
      if (event.oldVersion < 1) {
        db.createObjectStore(STORES.settings);
        db.createObjectStore(STORES.pairs, { keyPath: 'id' });
        const history = db.createObjectStore(STORES.history, { keyPath: 'n', autoIncrement: true });
        history.createIndex('pairId', 'pairId');
        db.createObjectStore(STORES.grids, { keyPath: 'id' });
      }
      if (event.oldVersion < 2) db.createObjectStore(STORES.sharing, { keyPath: 'id' });
      if (event.oldVersion < 5) db.createObjectStore(STORES.presence, { keyPath: 'id' });
      if (event.oldVersion < 4) db.createObjectStore(STORES.alertPush, { keyPath: 'id' });
      if (event.oldVersion < 3) {
        for (const name of [STORES.alertChannels, STORES.alertInbox, STORES.alertReplay, STORES.alertOutbox, STORES.alertMeta]) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      if (blocked) { req.result.close(); return; }
      req.result.onversionchange = () => { req.result.close(); dbPromise = null; };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

// Browser tests inspect the database through this. App code uses the transactions below.
export { open as openDatabase };

/**
 * One atomic transaction. `read(stores)` starts requests; when all have finished, `work(results,
 * stores)` changes the stores and returns the value this resolves to once everything is saved.
 * `work` must be synchronous: finish crypto and transports first. If it throws, nothing is saved
 * and this rejects with that error.
 * @param {string[]} names from STORES
 * @param {(stores: Record<string, IDBObjectStore>) => IDBRequest[]} read
 */
export async function storeTransaction(names, read, work, { mode = 'readwrite', durability = 'strict', message = 'Your change could not be saved.' } = {}) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode, { durability });
    const stores = Object.fromEntries(names.map((name) => [name, tx.objectStore(name)]));
    let result, failure;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || tx.error || new Error(message));
    tx.onerror = () => { failure ||= tx.error; };
    const requests = read(stores);
    let remaining = requests.length;
    for (const request of requests) request.onsuccess = () => {
      if (--remaining) return;
      try {
        result = work(requests.map((done) => done.result), stores);
        if (result?.then) throw new Error('Storage transactions must be synchronous');
      } catch (error) { failure = error; tx.abort(); }
    };
  });
}

/** Loads whole stores of rows keyed by `id`. put() and remove() keep `tables` and the disk in step. */
export function tableTransaction(names, work, options) {
  return storeTransaction(names, (stores) => names.map((name) => stores[name].getAll()), (results, stores) => {
    const tables = Object.fromEntries(names.map((name, i) => [name, new Map(results[i].map((row) => [row.id, row]))]));
    return work({
      tables,
      put(name, row) { stores[name].put(row); tables[name].set(row.id, row); },
      remove(name, id) { stores[name].delete(id); tables[name].delete(id); },
    });
  }, options);
}

/** Changes one list saved whole under a settings key. `work` edits `rows` in place. */
export function ledgerTransaction(key, work, message) {
  return storeTransaction([STORES.settings], ({ settings }) => [settings.get(key)], ([saved], { settings }) => {
    const rows = saved || [];
    const result = work(rows);
    settings.put(rows, key);
    return result;
  }, { message });
}

const run = (name, mode, request) => storeTransaction([name], (stores) => [request(stores[name])], ([result]) => result, { mode, durability: 'default' });

export const getSetting = (key) => run(STORES.settings, 'readonly', (s) => s.get(key));
export const setSetting = (key, value) => run(STORES.settings, 'readwrite', (s) => s.put(value, key));
/** Changes one setting as it is saved now. `change(saved)` returns the new value. */
export const updateSetting = (key, change) => storeTransaction([STORES.settings], ({ settings }) => [settings.get(key)], ([saved], { settings }) => {
  settings.put(change(saved), key);
});

export const listPairs = async () => (await run(STORES.pairs, 'readonly', (s) => s.getAll())).sort((a, b) => a.name.localeCompare(b.name));
export const getPair = (id) => run(STORES.pairs, 'readonly', (s) => s.get(id));
export const putPair = (pair) => changePair(pair.id, pair);
export const deletePair = (id) => changePair(id, null);
/** Changes the pair as it is saved now, in one step, so a stale screen cannot undo another change. */
export const updatePair = (id, change) => changePair(id, (saved) => {
  if (!saved) throw new Error('This pair is no longer on this device.');
  return change(saved);
});

/** Pair deletion/epoch changes retire mailboxes in the same transaction as the key change. */
function changePair(id, pair) {
  const { pairs, history, alertChannels, alertInbox, alertOutbox, alertPush, presence } = STORES;
  return storeTransaction([pairs, history, alertChannels, alertInbox, alertOutbox, alertPush, presence], (stores) => [stores[pairs].get(id)], ([old], stores) => {
    if (typeof pair === 'function') pair = pair(old);
    const rekeyed = pair && old && ((old.epoch ?? 0) !== (pair.epoch ?? 0) || old.role !== pair.role);
    if (rekeyed) { pair = { ...pair }; delete pair.presence; delete pair.pendingPresence; }
    if (!pair || rekeyed || old && old.presence?.binding !== pair.presence?.binding) retireRoutes(id, stores);
    if (pair) stores[pairs].put(pair);
    else {
      stores[pairs].delete(id);
      const cursor = stores[history].index('pairId').openCursor(IDBKeyRange.only(id));
      cursor.onsuccess = () => { if (cursor.result) { cursor.result.delete(); cursor.result.continue(); } };
    }
  }, { message: 'The pair change could not be saved' });
}

/** Closes every signed check, mailbox and background route of one pair, inside changePair's transaction. */
function retireRoutes(id, stores) {
  const { alertChannels, alertInbox, alertOutbox, alertPush, presence } = STORES;
  const each = (name, change) => {
    const rows = stores[name].getAll();
    rows.onsuccess = () => { for (const row of rows.result) change(row, stores[name]); };
  };
  each(presence, (row, store) => { if (row.pairId === id) store.put({ ...row, state: 'closed' }); });
  const channels = new Set();
  // Requests in one transaction run in order, so `channels` is complete before the rest are read.
  each(alertChannels, (row, store) => { if (row.pairId === id) { channels.add(row.id); store.delete(row.id); } });
  each(alertPush, (row, store) => { if (channels.has(row.id)) store.put({ ...row, enabled: false, status: 'needs-removal' }); });
  each(alertInbox, (row, store) => { if (channels.has(row.channel)) store.delete(row.id); });
  each(alertOutbox, (row, store) => {
    if (channels.has(row.channel) && ['queued', 'unconfirmed'].includes(row.state)) store.put({ ...row, cancelled: true, state: row.state === 'queued' ? 'cancelled' : 'unconfirmed' });
  });
}

/** Commit only the signing candidate the person just compared; retire old routes atomically. */
export function commitPresenceBinding(id, candidate) {
  const binding = crypto.randomUUID();
  return changePair(id, old => {
    if (!old || (old.epoch ?? 0) !== candidate.epoch || old.pendingPresence?.publicRaw !== candidate.ownRaw) throw new Error('The signing setup changed. Compare the keys again.');
    return { ...old, pendingPresence: null, presence: { ...old.pendingPresence, epoch: candidate.epoch, binding,
      peerKey: candidate.peerKey, peerRaw: candidate.peerRaw } };
  });
}

/** Records one check: kind (code|request|grid|refresh), result (verified|failed|declined|unanswered). */
export const addHistory = (entry) => run(STORES.history, 'readwrite', (s) => s.add({ at: Date.now(), ...entry }));
export const historyFor = (pairId) => run(STORES.history, 'readonly', (s) => s.index('pairId').getAll(pairId));
export const allHistory = () => run(STORES.history, 'readonly', (s) => s.getAll());

export const listGrids = () => run(STORES.grids, 'readonly', (s) => s.getAll());
export const getGrid = (id) => run(STORES.grids, 'readonly', (s) => s.get(id));
export const putGrid = (grid) => run(STORES.grids, 'readwrite', (s) => s.put(grid));
/** `change(grid)` edits the saved sheet in place; this resolves to what it returns. */
export const updateGrid = (id, change) => storeTransaction([STORES.grids], ({ grids }) => [grids.get(id)], ([saved], { grids }) => {
  if (!saved) throw new Error('This sheet is no longer on this device.');
  const result = change(saved);
  grids.put(saved);
  return result;
});
export const deleteGrid = (id) => run(STORES.grids, 'readwrite', (s) => s.delete(id));

export const SHARING_HISTORY_LIMIT = 100;
export const sharingHistory = async () => (await run(STORES.sharing, 'readonly', (s) => s.getAll())).sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
export const clearSharingHistory = () => run(STORES.sharing, 'readwrite', (s) => s.clear());

/** Payload-free disclosure snapshots only. A transaction prevents concurrent-tab lost writes. */
export const recordSharing = (entry) => storeTransaction([STORES.sharing], ({ sharing }) => [sharing.getAll()], ([saved], { sharing }) => {
  const entries = saved.filter((item) => item.id !== entry.id).concat(entry)
    .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
  sharing.put(entry);
  for (const old of entries.slice(SHARING_HISTORY_LIMIT)) sharing.delete(old.id);
}, { durability: 'default' });

/** Deletes every pair, grid, setting and history entry on this device. */
export async function wipe() {
  const db = await open();
  db.close();
  dbPromise = null;
  await new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = resolve;
    req.onerror = () => reject(req.error);
    req.onblocked = resolve;
  });
}

/** Asks the browser not to evict our storage. Returns whether storage is persistent. */
export async function requestPersistence() {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
