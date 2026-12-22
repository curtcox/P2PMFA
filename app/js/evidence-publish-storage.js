/** Separate ciphertext-only ledger. One intent per exact file; uncertainty never reopens dispatch. */
import { openDatabase } from './store.js';
import { FEATURES } from './disclosures.js';
import { sharing } from './sharing.js';
import { newEvidencePublication, requireEvidenceIntent } from './evidence-publication.js';
import { verifyOperationReceipt } from './providers/hashbin-operation.js';

async function transaction(work) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readwrite', { durability: 'strict' });
    const store = tx.objectStore('settings'), req = store.get('evidence-publish');
    let result, failure;
    req.onsuccess = () => {
      try { const rows = req.result || []; result = work(rows); store.put(rows, 'evidence-publish'); }
      catch (error) { failure = error; tx.abort(); }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || tx.error || new Error('The encrypted-file record could not be saved.'));
    tx.onerror = () => { failure ||= tx.error; };
  });
}
const agreed = revision => {
  const state = sharing.state();
  if (!state.saved || state.revision !== revision || sharing.mode(FEATURES.evidencePublish) !== 'own-account') throw new Error('Sharing changed. Reopen this page and read the details again.');
};
export async function listEvidencePublications() {
  const rows = await transaction(list => [...list].sort((a, b) => b.created - a.created));
  await Promise.all(rows.map(row => requireEvidenceIntent(row)));
  return rows;
}
export async function prepareEvidencePublication(body, keyFile, gate, revision, signal) {
  const intent = await newEvidencePublication(body, keyFile, gate, revision);
  return transaction(rows => {
    signal.throwIfAborted();
    const existing = rows.find(row => row.cid === intent.cid);
    if (existing) {
      if (existing.gate !== gate) throw new Error('Use this encrypted file’s saved request and original circle. Do not prepare it again.');
      return { ...existing };
    }
    if (rows.length >= 20) throw new Error('The saved publishing list is full. Keep using your encrypted files offline.');
    rows.push(intent); return { ...intent };
  });
}
export const bindEvidenceAccount = (id, account, revision, signal, policy) => transaction(rows => {
  signal.throwIfAborted(); agreed(revision);
  const row = rows.find(row => row.id === id);
  if (!row || row.accountId && row.accountId !== account) throw new Error('Use the original HashBin account for this saved file.');
  verifyOperationReceipt({ account_id: account, operation: null }, row);
  if (row.state === 'prepared') {
    if (!policy || policy.gate !== row.gate || row.circlePolicy && row.circlePolicy.account !== policy.account) throw new Error('Use the original DBA circle account for this file.');
    row.circlePolicy = { ...policy }; row.revision = revision;
  } else if (!row.accountId) throw new Error('The original publishing account is unavailable. Do not publish again.');
  row.accountId = account; return { ...row };
});
export const claimEvidencePublication = (prepared, revision, policy, signal) => transaction(rows => {
  signal.throwIfAborted(); agreed(revision);
  const row = rows.find(row => row.id === prepared.id);
  if (!row || row.state !== 'prepared' || row.revision !== revision || !row.accountId ||
      ['id', 'cid', 'body', 'gate', 'accountId', 'purpose', 'operationVersion'].some(key => row[key] !== prepared[key]) ||
      !policy || !row.circlePolicy || ['account', 'gate', 'policyVersion', 'n', 'minWaitS'].some(key => policy[key] !== row.circlePolicy[key]) ||
      policy.gate !== row.gate || !Number.isSafeInteger(policy.checkedAt) || Date.now() < policy.checkedAt - 30000 || Date.now() > policy.checkedAt + 30000) throw new Error('This file cannot be sent. Connect again, or check its saved receipt.');
  row.state = 'unconfirmed'; row.started = Date.now(); return { ...row };
});
export const finishEvidencePublication = (id, result, revision, signal) => transaction(rows => {
  signal.throwIfAborted(); agreed(revision);
  const row = rows.find(row => row.id === id);
  if (!row || row.state !== 'unconfirmed') throw new Error('This file is not waiting for a publishing receipt.');
  if (result.outcome === 'stored') {
    const proof = verifyOperationReceipt({ account_id: result.operationReceipt?.accountId, operation: result.operationReceipt?.operation }, row);
    if (result.cid !== row.cid || proof.operation?.state !== 'stored' || proof.operation.receipt.cost_cents !== result.costCents) throw new Error('The original publishing receipt was not confirmed.');
    Object.assign(row, { state: 'stored', confirmed: Date.now(), costCents: result.costCents, operationReceipt: proof });
  }
  return { ...row };
});
