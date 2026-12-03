import { expect, test } from '@playwright/test';
import { inboxFixture, loadMailbox } from './mailbox-helpers.js';

const queue = (page, fixture, operationId) => page.evaluate(async ({ f, operationId }) => {
  const m = window.mailbox;
  return m.queueOutgoingAlert(f.handle, await m.importSecret(Uint8Array.from(f.raw)),
    { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true }, { operationId, now: () => f.now });
}, { f: fixture, operationId });

test('one operation commits one envelope across tabs and remains unconfirmed after tab closure', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const a = await context.newPage(), b = await context.newPage();
    await loadMailbox(a); await loadMailbox(b); const fixture = await inboxFixture(a);
    const operationId = 'a1111111-1111-4111-8111-111111111111';
    const rows = await Promise.all([queue(a, fixture, operationId), queue(b, fixture, operationId)]);
    expect(rows[0]).toEqual(rows[1]);
    expect(rows[0]).toMatchObject({ state: 'queued', operationId });
    const begin = page => page.evaluate(({ f, id }) => window.mailbox.beginOutgoingAttempt(f.handle, id, { now: () => f.now }), { f: fixture, id: rows[0].id });
    const claims = await Promise.all([begin(a), begin(b)]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    const started = claims.find(Boolean);
    expect(started).toMatchObject({ state: 'unconfirmed', envelope: rows[0].envelope });
    await a.close(); await b.close();
    const restarted = await context.newPage(); await loadMailbox(restarted);
    const retried = await queue(restarted, fixture, operationId);
    expect(retried).toEqual(started);
    const after = await restarted.evaluate(async ({ f, id }) => {
      const m = window.mailbox, opts = { now: () => f.now };
      return { next: await m.beginOutgoingAttempt(f.handle, id, opts), rows: await m.listAlertOutbox(opts) };
    }, { f: fixture, id: started.id });
    expect(after.next).toBeNull(); expect(after.rows).toHaveLength(1); expect(after.rows[0].state).toBe('unconfirmed');
  } finally { await context.close(); }
});

test('verified absence permits the same ciphertext and key; stale attempt results cannot overwrite it', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const row = await queue(page, fixture, 'a2222222-2222-4222-8222-222222222222');
  const result = await page.evaluate(async ({ f, row }) => {
    const m = window.mailbox, opts = { now: () => f.now };
    const first = await m.beginOutgoingAttempt(f.handle, row.id, opts);
    const absent = await m.reconcileOutgoingAttempt(f.handle, row.id, first.attempt, { outcome: 'absent' }, opts);
    const second = await m.beginOutgoingAttempt(f.handle, row.id, opts);
    const stale = await m.reconcileOutgoingAttempt(f.handle, row.id, first.attempt, { outcome: 'delivered', receiptId: 'old-receipt' }, opts);
    const delivered = await m.reconcileOutgoingAttempt(f.handle, row.id, second.attempt, { outcome: 'delivered', receiptId: 'test-service-receipt' }, opts);
    const duplicateCompletion = await m.reconcileOutgoingAttempt(f.handle, row.id, second.attempt, { outcome: 'delivered', receiptId: 'duplicate' }, opts);
    return { absent, first, second, stale, delivered, duplicateCompletion, rows: await m.listAlertOutbox(opts), next: await m.beginOutgoingAttempt(f.handle, row.id, opts) };
  }, { f: fixture, row });
  expect(result.absent).toBe(true); expect(result.stale).toBe(false); expect(result.delivered).toBe(true);
  expect(result.duplicateCompletion).toBe(false); expect(result.next).toBeNull();
  expect(result.first.envelope).toBe(result.second.envelope); expect(result.first.operationId).toBe(result.second.operationId);
  expect(result.first.attempt).not.toBe(result.second.attempt);
  expect(result.rows[0]).toMatchObject({ state: 'delivered', receiptId: 'test-service-receipt' });
});

test('cancellation and expiry preserve uncertainty; they do not establish absence', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const queued = await queue(page, fixture, 'a3333333-3333-4333-8333-333333333333');
  const unknown = await queue(page, fixture, 'a4444444-4444-4444-8444-444444444444');
  const expired = await queue(page, fixture, 'a5555555-5555-4555-8555-555555555555');
  const result = await page.evaluate(async ({ f, queued, unknown, expired }) => {
    const m = window.mailbox, opts = { now: () => f.now };
    const attempt = await m.beginOutgoingAttempt(f.handle, unknown.id, opts);
    await m.cancelOutgoingAlert(f.handle, queued.id, opts);
    await m.cancelOutgoingAlert(f.handle, unknown.id, opts);
    const cancelledDispatch = await m.beginOutgoingAttempt(f.handle, queued.id, opts);
    const later = { now: () => f.now + 600 };
    const expiredDispatch = await m.beginOutgoingAttempt(f.handle, expired.id, later);
    const rows = await m.listAlertOutbox(later);
    const absent = await m.reconcileOutgoingAttempt(f.handle, unknown.id, attempt.attempt, { outcome: 'absent' }, later);
    return { cancelledDispatch, expiredDispatch, rows, absent, after: await m.listAlertOutbox(later) };
  }, { f: fixture, queued, unknown, expired });
  expect(result.cancelledDispatch).toBeNull(); expect(result.expiredDispatch).toBeNull();
  expect(result.rows.find(x => x.id === unknown.id)).toMatchObject({ state: 'unconfirmed', cancelled: true });
  expect(result.rows.find(x => x.id === expired.id).state).toBe('expired');
  expect(result.absent).toBe(true); expect(result.after.find(x => x.id === unknown.id).state).toBe('cancelled');
});

test('failed queue and attempt commits cannot authorize dispatch', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const result = await page.evaluate(async f => {
    const m = window.mailbox, opts = { now: () => f.now }, operationId = crypto.randomUUID();
    const key = await m.importSecret(Uint8Array.from(f.raw));
    const event = { created: f.now, expires: f.now + 600, reason: 'check-failed', practice: true };
    const original = IDBObjectStore.prototype.put;
    const failWrites = () => { IDBObjectStore.prototype.put = function (...args) {
      const request = original.apply(this, args);
      if (this.name === 'alertOutbox') request.onsuccess = () => this.transaction.abort();
      return request;
    }; };
    let queueRejected = false, attemptRejected = false, receiptRejected = false;
    failWrites();
    try { await m.queueOutgoingAlert(f.handle, key, event, { ...opts, operationId }); } catch { queueRejected = true; }
    IDBObjectStore.prototype.put = original;
    const empty = await m.listAlertOutbox(opts);
    const row = await m.queueOutgoingAlert(f.handle, key, event, { ...opts, operationId });
    failWrites();
    try { await m.beginOutgoingAttempt(f.handle, row.id, opts); } catch { attemptRejected = true; }
    IDBObjectStore.prototype.put = original;
    const queued = await m.listAlertOutbox(opts);
    const attempt = await m.beginOutgoingAttempt(f.handle, row.id, opts);
    failWrites();
    try { await m.reconcileOutgoingAttempt(f.handle, row.id, attempt.attempt, { outcome: 'delivered', receiptId: 'saved-at-service' }, opts); } catch { receiptRejected = true; }
    IDBObjectStore.prototype.put = original;
    return { queueRejected, attemptRejected, receiptRejected, empty, queued, after: await m.listAlertOutbox(opts) };
  }, fixture);
  expect(result.queueRejected).toBe(true); expect(result.attemptRejected).toBe(true); expect(result.receiptRejected).toBe(true);
  expect(result.empty).toEqual([]); expect(result.queued[0].state).toBe('queued'); expect(result.after[0].state).toBe('unconfirmed');
});

test('channel close and wipe fence late encryption and completion', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const queued = await queue(page, fixture, 'a6666666-6666-4666-8666-666666666666');
  const unknown = await queue(page, fixture, 'a7777777-7777-4777-8777-777777777777');
  const result = await page.evaluate(async ({ f, queued, unknown }) => {
    const m = window.mailbox, opts = { now: () => f.now };
    const first = await m.beginOutgoingAttempt(f.handle, unknown.id, opts);
    const original = crypto.subtle.encrypt.bind(crypto.subtle);
    let started, resume;
    const waiting = new Promise(resolve => { started = resolve; });
    crypto.subtle.encrypt = async (...args) => {
      const value = await original(...args); started(); await new Promise(resolve => { resume = resolve; }); return value;
    };
    const pending = m.queueOutgoingAlert(f.handle, await m.importSecret(Uint8Array.from(f.raw)),
      { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true }, { ...opts, operationId: crypto.randomUUID() }).then(() => 'queued', () => 'rejected');
    await waiting; await m.closeAlertChannel(f.handle, opts); resume();
    const lateQueue = await pending; crypto.subtle.encrypt = original;
    let lateCompletionRejected = false;
    try { await m.reconcileOutgoingAttempt(f.handle, unknown.id, first.attempt, { outcome: 'delivered', receiptId: 'late' }, opts); } catch { lateCompletionRejected = true; }
    const rows = await m.listAlertOutbox(opts);
    await (await import('/js/store.js')).wipe();
    let staleRejected = false;
    try { await m.beginOutgoingAttempt(f.handle, queued.id, opts); } catch { staleRejected = true; }
    return { lateQueue, lateCompletionRejected, staleRejected, rows, afterWipe: await m.listAlertOutbox(opts) };
  }, { f: fixture, queued, unknown });
  expect(result.lateQueue).toBe('rejected'); expect(result.lateCompletionRejected).toBe(true); expect(result.staleRejected).toBe(true);
  expect(result.rows.find(x => x.id === queued.id)).toMatchObject({ state: 'cancelled', cancelled: true });
  expect(result.rows.find(x => x.id === unknown.id)).toMatchObject({ state: 'unconfirmed', cancelled: true });
  expect(result.afterWipe).toEqual([]);
});

test('an operation id cannot be reused with different contents or an invalid receipt', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const row = await queue(page, fixture, 'a8888888-8888-4888-8888-888888888888');
  const result = await page.evaluate(async ({ f, row }) => {
    const m = window.mailbox, opts = { now: () => f.now };
    const key = await m.importSecret(Uint8Array.from(f.raw));
    let conflict = false, missingId = false, invalidReceipt = false, invalidOutcome = false;
    try { await m.queueOutgoingAlert(f.handle, key, { created: f.now, expires: f.now + 600, reason: 'check-failed', practice: true }, { ...opts, operationId: row.operationId }); } catch { conflict = true; }
    try { await m.queueOutgoingAlert(f.handle, key, { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true }, opts); } catch { missingId = true; }
    const attempt = await m.beginOutgoingAttempt(f.handle, row.id, opts);
    try { await m.reconcileOutgoingAttempt(f.handle, row.id, attempt.attempt, { outcome: 'delivered', receiptId: '' }, opts); } catch { invalidReceipt = true; }
    try { await m.reconcileOutgoingAttempt(f.handle, row.id, attempt.attempt, { outcome: 'timeout' }, opts); } catch { invalidOutcome = true; }
    return { conflict, missingId, invalidReceipt, invalidOutcome, rows: await m.listAlertOutbox(opts) };
  }, { f: fixture, row });
  expect(result).toMatchObject({ conflict: true, missingId: true, invalidReceipt: true, invalidOutcome: true });
  expect(result.rows).toHaveLength(1); expect(result.rows[0].state).toBe('unconfirmed');
});
