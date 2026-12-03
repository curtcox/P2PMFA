import { expect, test } from '@playwright/test';
import { savedAlertFixture, expectNoRemoteRequests } from './saved-alert-helpers.js';

test('saved summaries reveal no message or key; explicit offline opening marks only this item read after stop', async ({ page, context }) => {
  const f = await savedAlertFixture(page);
  await expectNoRemoteRequests(page, async () => {
    await context.setOffline(true);
    const result = await page.evaluate(async f => {
      const m = await import('/js/saved-alerts.js'), { sharing } = await import('/js/sharing.js');
      sharing.stopAll();
      const before = await m.listSavedAlerts(f.pairId), opts = { signal: new AbortController().signal };
      const event = await m.openSavedAlert(f.handle, f.realId, opts);
      return { before, event, after: await m.listSavedAlerts(f.pairId) };
    }, f);
    expect(result.before).toHaveLength(2);
    expect(result.before.every(row => !row.read)).toBe(true);
    expect(Object.keys(result.before[0]).sort()).toEqual(['expires', 'handle', 'id', 'pairId', 'read', 'received']);
    expect(JSON.stringify(result.before)).not.toContain('envelope'); expect(JSON.stringify(result.before)).not.toContain('secret');
    expect(result.event).toMatchObject({ practice: false, reason: 'asked-to-wait' });
    expect(result.after.find(row => row.id === f.realId).read).toBe(true);
    expect(result.after.find(row => row.id === f.practiceId).read).toBe(false);
  });
});

test('dismissal retains replay protection and a failed read-mark write cannot show a successful open', async ({ page }) => {
  const f = await savedAlertFixture(page);
  const result = await page.evaluate(async f => {
    const m = await import('/js/saved-alerts.js'), s = await import('/js/store.js'), i = await import('/js/alert-inbox.js');
    const opts = { signal: new AbortController().signal }, put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value) {
      if (this.name === 'alertInbox' && value.read) throw new Error('Invented read-mark failure');
      return put.apply(this, arguments);
    };
    let failed;
    try { await m.openSavedAlert(f.handle, f.realId, opts); } catch (e) { failed = e.message; }
    finally { IDBObjectStore.prototype.put = put; }
    const unread = (await m.listSavedAlerts(f.pairId)).find(row => row.id === f.realId);
    await m.dismissSavedAlert(f.handle, f.realId, opts);
    let replay;
    try { await i.storeIncomingAlert(f.handle, (await s.getPair(f.pairId)).secret, f.envelope); } catch (e) { replay = e.message; }
    return { failed, unread, replay, after: await m.listSavedAlerts(f.pairId) };
  }, f);
  expect(result.failed).toContain('Invented read-mark failure'); expect(result.unread.read).toBe(false);
  expect(result.replay).toContain('already received'); expect(result.after).toHaveLength(1);
});

for (const change of ['abort', 'pair deletion', 'key refresh', 'expiry']) test(`${change} during decryption suppresses the opened result`, async ({ page }) => {
  const f = await savedAlertFixture(page);
  const result = await page.evaluate(async ({ f, change }) => {
    const m = await import('/js/saved-alerts.js'), s = await import('/js/store.js');
    const controller = new AbortController(); let time = f.now, release, entered;
    const ready = new Promise(resolve => { entered = resolve; }), decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
    crypto.subtle.decrypt = async (...args) => { const value = await decrypt(...args); entered(); await new Promise(resolve => { release = resolve; }); return value; };
    const pending = m.openSavedAlert(f.handle, f.realId, { signal: controller.signal, now: () => time })
      .then(event => ({ event }), e => ({ error: e.message }));
    await ready;
    if (change === 'abort') controller.abort();
    if (change === 'pair deletion') await s.deletePair(f.pairId);
    if (change === 'key refresh') await s.putPair({ ...(await s.getPair(f.pairId)), epoch: 1 });
    if (change === 'expiry') time += 600;
    release(); const outcome = await pending; crypto.subtle.decrypt = decrypt;
    return { outcome, rows: await m.listSavedAlerts(null, { now: () => time }) };
  }, { f, change });
  expect(result.outcome.error).toBeTruthy(); expect(result.outcome.event).toBeUndefined();
  if (change === 'abort') expect(result.rows.find(row => row.id === f.realId).read).toBe(false);
  else expect(result.rows).toEqual([]);
});
