/**
 * Local storage for the ID app: IndexedDB in this browser only. Pair secrets are stored as
 * non-extractable CryptoKeys, which IndexedDB keeps without exposing their bytes.
 *
 * Stores: settings (key/value), pairs (by id), history (auto id), grids (by id).
 */
const DB_NAME = 'p2pmfa';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('settings');
      db.createObjectStore('pairs', { keyPath: 'id' });
      const history = db.createObjectStore('history', { keyPath: 'n', autoIncrement: true });
      history.createIndex('pairId', 'pairId');
      db.createObjectStore('grids', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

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
export const putPair = (pair) => run('pairs', 'readwrite', (s) => s.put(pair));
export async function deletePair(id) {
  await run('pairs', 'readwrite', (s) => s.delete(id));
  const items = await historyFor(id);
  await run('history', 'readwrite', (s) => { for (const item of items) s.delete(item.n); });
}

/** Records one check: kind (code|request|grid|refresh), result (verified|failed|declined|unanswered). */
export const addHistory = (entry) => run('history', 'readwrite', (s) => s.add({ at: Date.now(), ...entry }));
export const historyFor = (pairId) => run('history', 'readonly', (s) => s.index('pairId').getAll(pairId));
export const allHistory = () => run('history', 'readonly', (s) => s.getAll());

export const listGrids = () => run('grids', 'readonly', (s) => s.getAll());
export const getGrid = (id) => run('grids', 'readonly', (s) => s.get(id));
export const putGrid = (grid) => run('grids', 'readwrite', (s) => s.put(grid));
export const deleteGrid = (id) => run('grids', 'readwrite', (s) => s.delete(id));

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
