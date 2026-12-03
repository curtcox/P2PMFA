import { expect, test } from '@playwright/test';
import { inboxFixture, loadMailbox } from './mailbox-helpers.js';

async function fixture(page) {
  await loadMailbox(page);
  const f = await inboxFixture(page);
  await page.evaluate(async f => {
    const m = window.mailbox;
    await m.alertTransaction(state => {
      const row = state.tables.alertChannels.get(f.handle.id);
      state.put('alertChannels', { ...row, verified: true, providerBinding: {
        provider: 'subetha', topic: '@sender/alerts', actorHandle: 'sender', purpose: 'send', readerAccountId: 'acct_01K00000000000000000000000',
      } });
    }, () => f.now);
  }, f);
  return f;
}

const queue = (page, f, later = 0) => page.evaluate(async ({ f, later }) => {
  const m = window.mailbox, { queueCallbackAlert } = await import('/js/callback-outbox.js');
  return queueCallbackAlert(f.handle, await m.importSecret(Uint8Array.from(f.raw)), { now: () => f.now + later });
}, { f, later });

test('callback reservations share one envelope across tabs, dispatch once and survive restart', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const a = await context.newPage(), b = await context.newPage();
    const f = await fixture(a); await loadMailbox(b);
    const rows = await Promise.all([queue(a, f), queue(b, f)]);
    expect(rows[0]).toEqual(rows[1]); expect(rows[0].practice).toBe(false);
    const claims = await Promise.all([a, b].map(page => page.evaluate(({ f, id }) =>
      window.mailbox.beginOutgoingAttempt(f.handle, id, { now: () => f.now }), { f, id: rows[0].id })));
    expect(claims.filter(Boolean)).toHaveLength(1);
    const started = claims.find(Boolean);
    await a.close(); await b.close();
    const reopened = await context.newPage(); await loadMailbox(reopened);
    expect(await queue(reopened, f)).toEqual(started);
    const opened = await reopened.evaluate(async ({ f, row }) => {
      const m = window.mailbox, now = () => f.now;
      const event = await m.receiveCircleAlert(await m.importSecret(Uint8Array.from(f.raw)),
        { ...f.context, pairId: Uint8Array.from(f.context.pairId) }, row.envelope, { now, claim: async () => true });
      await m.reconcileOutgoingAttempt(f.handle, row.id, row.attempt, { outcome: 'delivered', receiptId: 'service-receipt' }, { now });
      return event;
    }, { f, row: started });
    expect(opened).toMatchObject({ practice: false, reason: 'asked-to-wait', created: f.now, expires: f.now + 600 });
    expect(await queue(reopened, f, 599)).toMatchObject({ id: started.id, state: 'delivered', receiptId: 'service-receipt' });
    const next = await queue(reopened, f, 600);
    expect(next.operationId).not.toBe(started.operationId); expect(next.queued).toBe(f.now + 600);
  } finally { await context.close(); }
});

test('an interrupted encryption keeps the reserved intent; failed writes cannot authorize a callback', async ({ page }) => {
  const f = await fixture(page);
  const recovered = await page.evaluate(async f => {
    const m = window.mailbox, { queueCallbackAlert } = await import('/js/callback-outbox.js'), now = () => f.now;
    let encryption;
    try { await queueCallbackAlert(f.handle, null, { now }); } catch (e) { encryption = e.message; }
    const reserved = await m.alertTransaction(state => state.tables.alertMeta.get(`callback:${f.handle.id}`), now);
    const row = await queueCallbackAlert(f.handle, await m.importSecret(Uint8Array.from(f.raw)), { now });
    return { encryption, reserved, row };
  }, f);
  expect(recovered.encryption).toBeTruthy(); expect(recovered.row.operationId).toBe(recovered.reserved.operationId);
  const fail = await page.evaluate(async f => {
    const m = window.mailbox, { queueCallbackAlert } = await import('/js/callback-outbox.js');
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value) {
      if (this.name === 'alertMeta' && value.id.startsWith('callback:')) throw new Error('Invented callback reservation failure');
      return put.apply(this, arguments);
    };
    try { await queueCallbackAlert(f.handle, await m.importSecret(Uint8Array.from(f.raw)), { now: () => f.now + 600 }); }
    catch (e) { return e.message; }
    finally { IDBObjectStore.prototype.put = put; }
  }, f);
  expect(fail).toContain('Invented callback reservation failure');
});

test('uncertain expired sends block new intents; unverified, receiving and retired routes cannot queue', async ({ page }) => {
  const f = await fixture(page), row = await queue(page, f);
  const result = await page.evaluate(async ({ f, row }) => {
    const m = window.mailbox, { queueCallbackAlert } = await import('/js/callback-outbox.js');
    const key = await m.importSecret(Uint8Array.from(f.raw)), errors = {};
    await m.beginOutgoingAttempt(f.handle, row.id, { now: () => f.now });
    try { await queueCallbackAlert(f.handle, key, { now: () => f.now + 600 }); } catch (e) { errors.uncertain = e.message; }
    const now = () => f.now + 600;
    for (const [label, edit] of [['unverified', { verified: false }], ['receiving', { verified: true, providerBinding: { purpose: 'receive' } }]]) {
      await m.alertTransaction(state => state.put('alertChannels', { ...state.tables.alertChannels.get(f.handle.id), ...edit }), now);
      try { await queueCallbackAlert(f.handle, key, { now }); } catch (e) { errors[label] = e.message; }
    }
    await m.closeAlertChannel(f.handle, { now });
    try { await queueCallbackAlert(f.handle, key, { now }); } catch (e) { errors.closed = e.message; }
    return errors;
  }, { f, row });
  expect(result.uncertain).toContain('previous send');
  expect(result.unverified).toContain('practice check'); expect(result.receiving).toContain('practice check');
  expect(result.closed).toContain('closed');
});
