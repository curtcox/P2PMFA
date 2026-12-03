import { expect, test } from '@playwright/test';
import { inboxFixture, loadMailbox } from './mailbox-helpers.js';

async function seedQueues(page, fixture) {
  return page.evaluate(async f => {
    const m = window.mailbox, opts = { now: () => f.now }, key = await m.importSecret(Uint8Array.from(f.raw));
    const inbox = await m.storeIncomingAlert(f.handle, key, f.envelope, opts);
    const send = () => m.queueOutgoingAlert(f.handle, key, { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true }, { ...opts, operationId: crypto.randomUUID() });
    const queued = await send(), attempt = await m.beginOutgoingAttempt(f.handle, (await send()).id, opts);
    return { inbox, queued, attempt };
  }, fixture);
}

test('renaming keeps queues; refresh and undo invalidate bindings without losing replay protection', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page), saved = await seedQueues(page, fixture);
  const result = await page.evaluate(async ({ f, saved }) => {
    const m = window.mailbox, opts = { now: () => f.now }, id = m.toHex(Uint8Array.from(f.context.pairId));
    const pair = await m.getPair(id);
    await m.putPair({ ...pair, name: 'Renamed locally' });
    const before = await m.listAlertInbox(f.handle, opts);
    await m.putPair({ ...pair, epoch: 1 });
    let oldHandleRejected = false;
    try { await m.beginOutgoingAttempt(f.handle, saved.queued.id, opts); } catch { oldHandleRejected = true; }
    const rows = await m.listAlertOutbox(opts);
    await m.putPair({ ...pair, epoch: 0 });
    const next = await m.createAlertChannel({ ...f.context, pairId: Uint8Array.from(f.context.pairId) }, opts);
    let replayRejected = false;
    try { await m.storeIncomingAlert(next, await m.importSecret(Uint8Array.from(f.raw)), f.envelope, opts); } catch { replayRejected = true; }
    return { before, rows, oldHandleRejected, replayRejected, inbox: await m.listAlertInbox(next, opts) };
  }, { f: fixture, saved });
  expect(result.before).toHaveLength(1); expect(result.oldHandleRejected).toBe(true); expect(result.replayRejected).toBe(true);
  expect(result.rows.find(row => row.id === saved.queued.id)).toMatchObject({ state: 'cancelled', cancelled: true });
  expect(result.rows.find(row => row.id === saved.attempt.id)).toMatchObject({ state: 'unconfirmed', cancelled: true });
  expect(result.inbox).toEqual([]);
});

test('deleting a pair during encryption prevents late queue creation and closes its inbox', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page), saved = await seedQueues(page, fixture);
  const result = await page.evaluate(async ({ f, saved }) => {
    const m = window.mailbox, opts = { now: () => f.now }, id = m.toHex(Uint8Array.from(f.context.pairId));
    await m.addHistory({ pairId: id, result: 'verified', kind: 'code' });
    const original = crypto.subtle.encrypt.bind(crypto.subtle);
    let started, resume;
    const waiting = new Promise(resolve => { started = resolve; });
    crypto.subtle.encrypt = async (...args) => {
      const value = await original(...args); started(); await new Promise(resolve => { resume = resolve; }); return value;
    };
    const pending = m.queueOutgoingAlert(f.handle, await m.importSecret(Uint8Array.from(f.raw)),
      { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true }, { ...opts, operationId: crypto.randomUUID() }).then(() => 'queued', () => 'rejected');
    await waiting; await m.deletePair(id); resume();
    const lateQueue = await pending; crypto.subtle.encrypt = original;
    let inboxRejected = false, newBindingRejected = false, lateReceiptRejected = false;
    try { await m.listAlertInbox(f.handle, opts); } catch { inboxRejected = true; }
    try { await m.createAlertChannel({ ...f.context, pairId: Uint8Array.from(f.context.pairId) }, opts); } catch { newBindingRejected = true; }
    try { await m.reconcileOutgoingAttempt(f.handle, saved.attempt.id, saved.attempt.attempt, { outcome: 'delivered', receiptId: 'late' }, opts); } catch { lateReceiptRejected = true; }
    return { lateQueue, inboxRejected, newBindingRejected, lateReceiptRejected, history: await m.historyFor(id), pair: await m.getPair(id), rows: await m.listAlertOutbox(opts) };
  }, { f: fixture, saved });
  expect(result).toMatchObject({ lateQueue: 'rejected', inboxRejected: true, newBindingRejected: true, lateReceiptRejected: true, history: [] });
  expect(result.pair).toBeUndefined(); expect(result.rows).toHaveLength(2);
  expect(result.rows.find(row => row.id === saved.queued.id).state).toBe('cancelled');
  expect(result.rows.find(row => row.id === saved.attempt.id).state).toBe('unconfirmed');
});

test('failed retirement rolls back the pair change and all queue changes together', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page), saved = await seedQueues(page, fixture);
  const result = await page.evaluate(async ({ f, saved }) => {
    const m = window.mailbox, opts = { now: () => f.now }, id = m.toHex(Uint8Array.from(f.context.pairId)), pair = await m.getPair(id);
    const original = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (...args) {
      const request = original.apply(this, args);
      if (this.name === 'alertChannels') request.onsuccess = () => this.transaction.abort();
      return request;
    };
    let rejected = false;
    try { await m.putPair({ ...pair, epoch: 1 }); } catch { rejected = true; }
    finally { IDBObjectStore.prototype.delete = original; }
    const inbox = await m.listAlertInbox(f.handle, opts);
    return { rejected, inbox, pair: await m.getPair(id), queued: (await m.listAlertOutbox(opts)).find(row => row.id === saved.queued.id) };
  }, { f: fixture, saved });
  expect(result.rejected).toBe(true); expect(result.pair.epoch).toBe(0); expect(result.inbox).toHaveLength(1);
  expect(result.queued).toMatchObject({ state: 'queued', cancelled: false });
});

test('a full replay set rejects receipt without evicting markers, even with an empty inbox', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const result = await page.evaluate(async f => {
    const m = window.mailbox, opts = { now: () => f.now };
    // Seed already-retained marker fixtures; the tested incoming envelope is authenticated.
    await m.alertTransaction(state => {
      for (let n = 0; n < m.ALERT_REPLAY_LIMIT; n++) state.put('alertReplay', { id: `retained-fixture-${n}`, expires: f.now + 600 });
    }, opts.now);
    let rejected = false;
    try { await m.storeIncomingAlert(f.handle, await m.importSecret(Uint8Array.from(f.raw)), f.envelope, opts); } catch { rejected = true; }
    return { rejected, inbox: await m.listAlertInbox(f.handle, opts), markers: await m.alertTransaction(state => state.tables.alertReplay.size, opts.now), limit: m.ALERT_REPLAY_LIMIT };
  }, fixture);
  expect(result.rejected).toBe(true); expect(result.inbox).toEqual([]); expect(result.markers).toBe(result.limit);
});
