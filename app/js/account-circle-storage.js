/** Durable binding ledger. Attempts never reopen; proof reads never release protection. */
import { openDatabase } from './store.js';
import { sharing } from './sharing.js';
import { FEATURE, verifySetup, verifySaved, verifyRelease } from './providers/account-circle.js';

const fail = () => new Error('The saved account circle was not confirmed. Reopen it before continuing.');
const clone = value => structuredClone(value);
async function transaction(work) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readwrite', { durability: 'strict' }), store = tx.objectStore('settings'), req = store.get(FEATURE);
    let result, failure;
    req.onsuccess = () => {
      try { const rows = req.result || []; result = clone(work(rows)); store.put(rows, FEATURE); }
      catch (e) { failure = e; tx.abort(); }
    };
    tx.oncomplete = () => resolve(result); tx.onabort = () => reject(failure || tx.error || fail()); tx.onerror = () => { failure ||= tx.error; };
  });
}
function fence(revision, signal) {
  signal.throwIfAborted(); const s = sharing.state();
  if (!s.saved || s.revision !== revision || sharing.mode(FEATURE) !== 'own-account') throw fail();
}
export const listAccountCircles = () => transaction(rows => [...rows].reverse());
export function importAccountCircle(value, { signal, allowLocal = false } = {}) {
  const setup = verifySetup(value, { allowLocal });
  return transaction(rows => {
    signal.throwIfAborted();
    const old = rows.find(r => r.setup.binding === setup.binding);
    if (old) { if (JSON.stringify(old.setup) !== JSON.stringify(setup)) throw fail(); return old; }
    if (rows.length >= 20) throw new Error('Twenty account-circle records are saved. Keep these original records for review.');
    const row = { setup, imported: Date.now(), attempted: false, view: null, policy: null, review: null, check: null, checked: null };
    rows.push(row); return row;
  });
}
export const saveBindingView = (setup, view, revision, signal, policy = null) => transaction(rows => {
  fence(revision, signal); const row = rows.find(r => r.setup.binding === setup.binding); if (!row) throw fail();
  const verified = verifySaved(view, row.setup, row.view?.binding);
  if (policy && (policy.account !== row.setup.dba_account || policy.gate !== row.setup.gate)) throw fail();
  // A server pending/active record is protective even if this browser never dispatched.
  if (verified.binding) row.attempted = true;
  row.view = verified; row.checked = Date.now(); if (policy) row.policy = clone(policy); return row;
});
export const claimBindingActivation = (setup, policy, revision, signal) => transaction(rows => {
  fence(revision, signal); const row = rows.find(r => r.setup.binding === setup.binding), old = row?.policy;
  if (!row || row.attempted || !row.view?.draft || row.view.binding || !policy || !old ||
      ['account', 'gate', 'policyVersion', 'n', 'minWaitS'].some(k => old[k] !== policy[k]) || policy.account !== row.setup.dba_account ||
      !Number.isSafeInteger(policy.checkedAt) || Date.now() < policy.checkedAt - 30000 || Date.now() > policy.checkedAt + 30000) throw fail();
  row.attempted = true; row.started = Date.now(); return row;
});
export const saveBindingReview = (setup, result, revision, signal, started) => transaction(rows => {
  fence(revision, signal); const row = rows.find(r => r.setup.binding === setup.binding); if (!row) throw fail();
  const provider = verifyRelease({ ...result.view, provider: result.provider }, row.setup, row.view?.binding, started);
  if (row.review && (provider.checked_at < row.review.checked_at || provider.binding.created_at !== row.review.binding.created_at ||
      row.review.binding.state === 'released' && (provider.binding.state !== 'released' || provider.binding.released_at !== row.review.binding.released_at))) throw fail();
  row.view = verifySaved(result.view, row.setup, row.view?.binding); row.review = provider; row.reviewed = Date.now(); row.attempted = true; return row;
});
export const claimBindingCheck = (setup, revision, signal) => transaction(rows => {
  fence(revision, signal); const row = rows.find(r => r.setup.binding === setup.binding);
  if (!row?.view?.binding || !row.review || row.check || row.view.binding.state === 'released') throw fail();
  const claim = { id: crypto.randomUUID(), started: Date.now() }; row.check = claim; return claim;
});
export const finishBindingCheck = (setup, claim, view, revision, signal) => transaction(rows => {
  fence(revision, signal); const row = rows.find(r => r.setup.binding === setup.binding);
  if (!row?.check || row.check.id !== claim.id) throw fail();
  row.view = verifySaved(view, row.setup, row.view?.binding); row.checked = Date.now(); row.check = null; return row;
});
