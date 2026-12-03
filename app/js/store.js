/**
 * Local storage for the ID app: IndexedDB in this browser only. Pair secrets are stored as
 * non-extractable CryptoKeys, which IndexedDB keeps without exposing their bytes.
 *
 * Stores: settings, pairs, history, grids, sharing; alert channels, inbox, replay, outbox, meta.
 */
const DB_NAME = 'p2pmfa';
const DB_VERSION = 4;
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
        db.createObjectStore('settings');
        db.createObjectStore('pairs', { keyPath: 'id' });
        const history = db.createObjectStore('history', { keyPath: 'n', autoIncrement: true });
        history.createIndex('pairId', 'pairId');
        db.createObjectStore('grids', { keyPath: 'id' });
      }
      if (event.oldVersion < 2) db.createObjectStore('sharing', { keyPath: 'id' });
      if (event.oldVersion < 4) db.createObjectStore('alertPush', { keyPath: 'id' });
      if (event.oldVersion < 3) {
        for (const name of ['alertChannels', 'alertInbox', 'alertReplay', 'alertOutbox', 'alertMeta']) db.createObjectStore(name, { keyPath: 'id' });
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

// Shared connection and version-change handling for atomic mailbox transactions.
export { open as openDatabase };

async function run(storeName, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    const req = fn(store);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const getSetting = (key) => run('settings', 'readonly', (s) => s.get(key));
export const setSetting = (key, value) => run('settings', 'readwrite', (s) => s.put(value, key));

export const listPairs = async () => (await run('pairs', 'readonly', (s) => s.getAll())).sort((a, b) => a.name.localeCompare(b.name));
export const getPair = (id) => run('pairs', 'readonly', (s) => s.get(id));
export const putPair = (pair) => changePair(pair.id, pair);
export const deletePair = (id) => changePair(id, null);

/** Pair deletion/epoch changes retire mailboxes in the same transaction as the key change. */
async function changePair(id, pair) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['pairs', 'history', 'alertChannels', 'alertInbox', 'alertOutbox', 'alertPush'], 'readwrite', { durability: 'strict' });
    const pairs = tx.objectStore('pairs');
    const old = pairs.get(id);
    old.onsuccess = () => {
      if (!pair || old.result && ((old.result.epoch ?? 0) !== (pair.epoch ?? 0) || old.result.role !== pair.role)) {
        const request = tx.objectStore('alertChannels').getAll();
        request.onsuccess = () => {
          const channels = new Set(request.result.filter(row => row.pairId === id).map(row => row.id));
          for (const channel of channels) tx.objectStore('alertChannels').delete(channel);
          const pushes = tx.objectStore('alertPush').getAll();
          pushes.onsuccess = () => {
            for (const row of pushes.result) if (channels.has(row.id)) tx.objectStore('alertPush').put({ ...row, enabled: false, status: 'needs-removal' });
          };
          for (const name of ['alertInbox', 'alertOutbox']) {
            const rows = tx.objectStore(name).getAll();
            rows.onsuccess = () => {
              for (const row of rows.result) if (channels.has(row.channel)) {
                if (name === 'alertInbox') tx.objectStore(name).delete(row.id);
                else if (['queued', 'unconfirmed'].includes(row.state)) tx.objectStore(name).put({ ...row, cancelled: true, state: row.state === 'queued' ? 'cancelled' : 'unconfirmed' });
              }
            };
          }
        };
      }
      if (pair) pairs.put(pair);
      else {
        pairs.delete(id);
        const cursor = tx.objectStore('history').index('pairId').openCursor(IDBKeyRange.only(id));
        cursor.onsuccess = () => { if (cursor.result) { cursor.result.delete(); cursor.result.continue(); } };
      }
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('The pair change could not be saved'));
  });
}

/** Records one check: kind (code|request|grid|refresh), result (verified|failed|declined|unanswered). */
export const addHistory = (entry) => run('history', 'readwrite', (s) => s.add({ at: Date.now(), ...entry }));
export const historyFor = (pairId) => run('history', 'readonly', (s) => s.index('pairId').getAll(pairId));
export const allHistory = () => run('history', 'readonly', (s) => s.getAll());

export const listGrids = () => run('grids', 'readonly', (s) => s.getAll());
export const getGrid = (id) => run('grids', 'readonly', (s) => s.get(id));
export const putGrid = (grid) => run('grids', 'readwrite', (s) => s.put(grid));
export const deleteGrid = (id) => run('grids', 'readwrite', (s) => s.delete(id));

export const SHARING_HISTORY_LIMIT = 100;
export const sharingHistory = async () => (await run('sharing', 'readonly', (s) => s.getAll())).sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
export const clearSharingHistory = () => run('sharing', 'readwrite', (s) => s.clear());

/** Payload-free disclosure snapshots only. A transaction prevents concurrent-tab lost writes. */
export async function recordSharing(entry) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sharing', 'readwrite');
    const store = tx.objectStore('sharing');
    const request = store.getAll();
    request.onsuccess = () => {
      const entries = request.result.filter((item) => item.id !== entry.id).concat(entry)
        .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
      store.put(entry);
      for (const old of entries.slice(SHARING_HISTORY_LIMIT)) store.delete(old.id);
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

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
