/** Local practice ledger. Never retry an attempted upload, even after a lost reply. */
import { openDatabase } from './store.js';
import { FEATURES } from './disclosures.js';
import { sharing } from './sharing.js';
import { newPracticeIntent, requirePracticeIntent } from './providers/hashbin-practice.js';
import { verifyOperationReceipt } from './providers/hashbin-operation.js';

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
export async function listPractices() {
  const rows = await transaction(list => [...list].sort((a, b) => b.created - a.created));
  await Promise.all(rows.map(row => requirePracticeIntent(row)));
  return rows;
}
export async function preparePractice(gate, revision) {
  const intent = await newPracticeIntent(gate, revision);
  intent.operationVersion = 1;
  return transaction(rows => {
    if (rows.length >= 20) {
      const removable = rows.findIndex(row => row.state !== 'unconfirmed');
      if (removable < 0) throw new Error('Check the saved unconfirmed practices first.');
      rows.splice(removable, 1);
    }
    rows.push(intent); return intent;
  });
}
export const claimPractice = (id, gate, revision, policy, signal) => transaction(rows => {
  signal?.throwIfAborted();
  const row = rows.find(row => row.id === id), current = sharing.state();
  if (!row || row.state !== 'prepared' || row.gate !== gate || row.revision !== revision ||
      !current.saved || current.revision !== revision || sharing.mode(FEATURES.practicePublish) !== 'own-account' ||
      row.operationVersion === 1 && (!row.accountId || !policy || !row.circlePolicy ||
        ['account', 'gate', 'policyVersion', 'n', 'minWaitS'].some(k => policy[k] !== row.circlePolicy[k]) || policy.gate !== gate ||
        !Number.isSafeInteger(policy.checkedAt) || Date.now() < policy.checkedAt - 30000 || Date.now() > policy.checkedAt + 30000)) throw new Error('This practice cannot be sent. Read the details and prepare a fresh practice.');
  row.state = 'unconfirmed'; row.started = Date.now(); return { ...row };
});
export const bindPracticeAccount = (id, account, revision, signal, policy) => transaction(rows => {
  signal.throwIfAborted();
  const row = rows.find(row => row.id === id), current = sharing.state();
  if (!row || row.operationVersion !== 1 || !current.saved || current.revision !== revision || sharing.mode(FEATURES.practicePublish) !== 'own-account' ||
      row.accountId && row.accountId !== account || !row.accountId && (row.state !== 'prepared' || row.revision !== revision)) throw new Error('Use this saved practice’s original HashBin account.');
  verifyOperationReceipt({ account_id: account, operation: null }, row);
  if (row.state === 'prepared') {
    if (!policy || policy.gate !== row.gate || row.circlePolicy && row.circlePolicy.account !== policy.account) throw new Error('Use this practice’s original DBA circle account.');
    row.circlePolicy = { ...policy };
  }
  row.accountId = account; return { ...row };
});
export const finishPractice = (id, result, revision) => transaction(rows => {
  if (sharing.state().revision !== revision || sharing.mode(FEATURES.practicePublish) !== 'own-account') throw new Error('Sharing changed. Check the saved practice after agreeing again.');
  const row = rows.find(row => row.id === id);
  if (!row || row.state !== 'unconfirmed') throw new Error('This practice is no longer waiting for readback.');
  if (result.outcome === 'stored' && result.cid === row.cid) {
    let proof = null;
    if (row.operationVersion === 1) {
      proof = verifyOperationReceipt({ account_id: result.operationReceipt?.accountId, operation: result.operationReceipt?.operation }, row);
      if (proof.operation?.state !== 'stored' || proof.operation.receipt.cost_cents !== result.costCents) throw new Error('The original publishing receipt was not confirmed.');
    }
    Object.assign(row, { state: 'stored', confirmed: Date.now(), costCents: result.costCents ?? null, ...(proof ? { operationReceipt: proof } : {}) });
  }
  return { ...row };
});
