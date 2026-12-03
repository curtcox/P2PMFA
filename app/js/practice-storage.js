/** Local practice ledger. Never retry an attempted upload, even after a lost reply. */
import { openDatabase } from './store.js';
import { sharing } from './sharing.js';
import { newPracticeIntent } from './providers/hashbin-practice.js';

async function transaction(work) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readwrite', { durability: 'strict' });
    const store = tx.objectStore('settings'), req = store.get('practice-publish');
    let result, failure;
    req.onsuccess = () => {
      try {
        const rows = req.result || [];
        result = work(rows); store.put(rows, 'practice-publish');
      } catch (e) { failure = e; tx.abort(); }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || tx.error || new Error('Practice could not be saved'));
    tx.onerror = () => { failure ||= tx.error; };
  });
}
export const listPractices = () => transaction(rows => [...rows].sort((a, b) => b.created - a.created));
export async function preparePractice(gate, revision) {
  const intent = await newPracticeIntent(gate, revision);
  return transaction(rows => {
    if (rows.length >= 20) {
      const removable = rows.findIndex(row => row.state !== 'unconfirmed');
      if (removable < 0) throw new Error('Check the saved unconfirmed practices first.');
      rows.splice(removable, 1);
    }
    rows.push(intent); return intent;
  });
}
export const claimPractice = (id, gate, revision) => transaction(rows => {
  const row = rows.find(row => row.id === id), current = sharing.state();
  if (!row || row.state !== 'prepared' || row.gate !== gate || row.revision !== revision ||
      !current.saved || current.revision !== revision || sharing.mode('practice-publish') !== 'own-account') throw new Error('This practice cannot be sent. Read the details and prepare a fresh practice.');
  row.state = 'unconfirmed'; row.started = Date.now(); return { ...row };
});
export const finishPractice = (id, result, revision) => transaction(rows => {
  if (sharing.state().revision !== revision || sharing.mode('practice-publish') !== 'own-account') throw new Error('Sharing changed. Check the saved practice after agreeing again.');
  const row = rows.find(row => row.id === id);
  if (!row || row.state !== 'unconfirmed') throw new Error('This practice is no longer waiting for readback.');
  if (result.outcome === 'stored' && result.cid === row.cid) Object.assign(row, { state: 'stored', confirmed: Date.now(), costCents: result.costCents ?? null });
  return { ...row };
});
