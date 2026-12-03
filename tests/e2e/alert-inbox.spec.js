import { expect, test } from '@playwright/test';
import { inboxFixture, loadMailbox } from './mailbox-helpers.js';

test('inbox and unread state survive tab closure; replay claims are atomic across tabs', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const a = await context.newPage(), b = await context.newPage();
    await loadMailbox(a); await loadMailbox(b);
    const fixture = await inboxFixture(a);
    await context.setOffline(true);
    const accept = page => page.evaluate(async f => {
      const m = window.mailbox;
      try {
        return await m.storeIncomingAlert(f.handle, await m.importSecret(Uint8Array.from(f.raw)), f.envelope, { now: () => f.now });
      } catch (error) { return { error: error.message }; }
    }, fixture);
    const received = await Promise.all([accept(a), accept(b)]);
    expect(received.filter(value => value.event)).toHaveLength(1);
    expect(received.filter(value => value.error)).toHaveLength(1);
    const id = received.find(value => value.event).id;
    await a.close(); await b.close();
    // A new page uses a fresh module instance and database connection.
    await context.setOffline(false);
    const restarted = await context.newPage(); await loadMailbox(restarted); await context.setOffline(true);
    const result = await restarted.evaluate(async ({ f, id }) => {
      const m = window.mailbox, options = { now: () => f.now };
      const key = await m.importSecret(Uint8Array.from(f.raw));
      const rows = await m.listAlertInbox(f.handle, options);
      const opened = await m.openInboxAlert(f.handle, id, key, options);
      await m.markInboxAlertRead(f.handle, id, options);
      const marked = await m.listAlertInbox(f.handle, options);
      await m.dismissInboxAlert(f.handle, id, options);
      let replayRejected = false;
      try { await m.storeIncomingAlert(f.handle, key, f.envelope, options); } catch { replayRejected = true; }
      return { rows, opened, marked, after: await m.listAlertInbox(f.handle, options), replayRejected };
    }, { f: fixture, id });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ id, read: false, envelope: fixture.envelope });
    expect(result.rows[0]).not.toHaveProperty('secret');
    expect(result.opened).toMatchObject({ practice: true, reason: 'asked-to-wait' });
    expect(result.marked[0].read).toBe(true);
    expect(result.after).toEqual([]);
    expect(result.replayRejected).toBe(true);
  } finally { await context.close(); }
});

test('failed inbox commit leaves neither a replay claim nor an inbox row', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const result = await page.evaluate(async f => {
    const m = window.mailbox, key = await m.importSecret(Uint8Array.from(f.raw)), opts = { now: () => f.now };
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = original.apply(this, args);
      if (this.name === 'alertInbox') request.onsuccess = () => this.transaction.abort();
      return request;
    };
    let rejected = false;
    try { await m.storeIncomingAlert(f.handle, key, f.envelope, opts); } catch { rejected = true; }
    finally { IDBObjectStore.prototype.put = original; }
    const empty = await m.listAlertInbox(f.handle, opts);
    const accepted = await m.storeIncomingAlert(f.handle, key, f.envelope, opts);
    return { rejected, empty, accepted, rows: await m.listAlertInbox(f.handle, opts) };
  }, fixture);
  expect(result.rejected).toBe(true); expect(result.empty).toEqual([]);
  expect(result.accepted.event.practice).toBe(true); expect(result.rows).toHaveLength(1);
});

test('closing a channel during decryption and wiping storage suppress late receipt', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const result = await page.evaluate(async f => {
    const m = window.mailbox, key = await m.importSecret(Uint8Array.from(f.raw)), opts = { now: () => f.now };
    const original = crypto.subtle.decrypt.bind(crypto.subtle);
    let resume, started;
    const waiting = new Promise(resolve => { started = resolve; });
    crypto.subtle.decrypt = async (...args) => {
      const value = await original(...args); started();
      await new Promise(resolve => { resume = resolve; }); return value;
    };
    const pending = m.storeIncomingAlert(f.handle, key, f.envelope, opts).then(() => 'received', () => 'rejected');
    await waiting;
    await m.closeAlertChannel(f.handle, opts);
    resume();
    const outcome = await pending;
    crypto.subtle.decrypt = original;
    const newChannel = await m.createAlertChannel({ ...f.context, pairId: Uint8Array.from(f.context.pairId) }, opts);
    const received = await m.storeIncomingAlert(newChannel, key, f.envelope, opts);
    // Deleting the original binding did not falsely claim the failed late packet.
    await (await import('/js/store.js')).wipe();
    let staleRejected = false;
    try { await m.storeIncomingAlert(newChannel, key, f.envelope, opts); } catch { staleRejected = true; }
    return { outcome, received, staleRejected };
  }, fixture);
  expect(result.outcome).toBe('rejected'); expect(result.received.event.practice).toBe(true);
  expect(result.staleRejected).toBe(true);
});

test('dismiss and rebind retain replay markers; expiry cleanup cannot be reversed by the clock', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const result = await page.evaluate(async f => {
    const m = window.mailbox, key = await m.importSecret(Uint8Array.from(f.raw)), opts = { now: () => f.now };
    await m.storeIncomingAlert(f.handle, key, f.envelope, opts);
    await m.closeAlertChannel(f.handle, opts);
    const next = await m.createAlertChannel({ ...f.context, pairId: Uint8Array.from(f.context.pairId) }, opts);
    let replayRejected = false;
    try { await m.storeIncomingAlert(next, key, f.envelope, opts); } catch { replayRejected = true; }
    const rows = await m.listAlertInbox(next, { now: () => f.now + 600 });
    let rollbackRejected = false;
    try { await m.storeIncomingAlert(next, key, f.envelope, opts); } catch { rollbackRejected = true; }
    return { replayRejected, rows, rollbackRejected };
  }, fixture);
  expect(result.replayRejected).toBe(true); expect(result.rows).toEqual([]); expect(result.rollbackRejected).toBe(true);
});

test('version-two migration keeps local data and the old sharing journal', async ({ page }) => {
  await page.goto('/icons/icon.svg');
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('p2pmfa', 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('settings').put('Pat', 'myName');
      db.createObjectStore('pairs', { keyPath: 'id' }).put({ id: 'a'.repeat(32), name: 'Sam' });
      db.createObjectStore('history', { keyPath: 'n', autoIncrement: true }).createIndex('pairId', 'pairId');
      db.createObjectStore('grids', { keyPath: 'id' });
      db.createObjectStore('sharing', { keyPath: 'id' }).put({ id: 'retained', at: 1 });
    };
    request.onsuccess = () => { request.result.close(); resolve(); }; request.onerror = () => reject(request.error);
  }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hello, Pat' })).toBeVisible();
  const saved = await page.evaluate(async () => {
    const store = await import('/js/store.js');
    const db = await store.openDatabase();
    return { name: await store.getSetting('myName'), pairs: await store.listPairs(), history: await store.sharingHistory(), version: db.version, stores: Array.from(db.objectStoreNames) };
  });
  expect(saved).toMatchObject({ name: 'Pat', pairs: [{ name: 'Sam' }], history: [{ id: 'retained' }], version: 4 });
  expect(saved.stores).toEqual(expect.arrayContaining(['alertInbox', 'alertOutbox', 'alertReplay', 'alertChannels']));
});
