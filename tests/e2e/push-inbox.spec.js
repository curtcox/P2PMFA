import { expect, test } from '@playwright/test';
import { inboxFixture, loadMailbox } from './mailbox-helpers.js';

test('a stop during notification display closes the late result and keeps the authenticated inbox', async ({ page }) => {
  await loadMailbox(page);
  const f = await inboxFixture(page);
  const result = await page.evaluate(async f => {
    const m = window.mailbox, push = await import('/js/push-inbox.js');
    const key = await m.importSecret(Uint8Array.from(f.raw));
    const pairId = m.toHex(Uint8Array.from(f.context.pairId));
    await m.putPair({ ...await m.getPair(pairId), secret: key });
    const binding = { topic: '@receiver/inbox', actorHandle: 'receiver', purpose: 'receive',
      topology: 'receiver-inbox', peerAccountId: 'acct_01K00000000000000000000000' };
    const context = { pairId: Uint8Array.from(f.context.pairId), epoch: 0, direction: 'b2a' };
    const handle = await m.createAlertChannel(context, { providerBinding: binding });
    const event = { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true };
    const practice = await m.storeIncomingAlert(handle, key, await m.sealCircleAlert(key, context, event));
    await m.verifyAlertChannel(handle, { inboxId: practice.id });
    await push.pushTransaction(s => {
      s.put('alertPush', { id: 'state', enabled: true, revision: m.sharing.state().revision });
      s.put('alertPush', { id: handle.id, enabled: true, generation: handle.generation, revision: m.sharing.state().revision });
    });
    const envelope = await m.sealCircleAlert(key, context, { ...event, practice: false });
    const value = { ...await m.publicationFor({ operationId: crypto.randomUUID(), queued: f.now, expires: event.expires, envelope }, binding), event: 'message' };
    let release, ready, closed = 0, unsubscribed = 0;
    const notices = [];
    const shown = new Promise(resolve => { ready = resolve; });
    const registration = {
      async showNotification(title, options) { ready(); await new Promise(resolve => { release = resolve; }); notices.push({ title, body: options.body, close() { closed++; } }); },
      async getNotifications() { return notices; },
      pushManager: { async getSubscription() { return { async unsubscribe() { unsubscribed++; return true; } }; } },
    };
    const pending = push.handleAlertPush(JSON.stringify(value), registration);
    await shown;
    await push.stopWorkerPush(registration);
    release(); await pending;
    const duplicate = await push.handleAlertPush(JSON.stringify(value), registration);
    return { closed, unsubscribed, duplicate, notices: notices.map(n => ({ title: n.title, body: n.body })),
      inbox: (await m.listAlertInbox(handle)).length };
  }, f);
  expect(result.closed).toBe(1);
  expect(result.unsubscribed).toBe(1);
  expect(result.duplicate).toBe(false);
  expect(result.inbox).toBe(2);
  expect(result.notices).toEqual([{ title: 'Open P2PMFA', body: 'Open the app to check a new alert.' }]);
});

test('worker authenticates signed checks with the pinned key and commits question state before generic notification', async ({ page }) => {
  await loadMailbox(page); const f = await inboxFixture(page);
  const result = await page.evaluate(async f => {
    const m = window.mailbox, push = await import('/js/push-inbox.js'), a4 = await import('/js/core/presence.js');
    const { listPresence } = await import('/js/presence-mailbox.js');
    const key = await m.importSecret(Uint8Array.from(f.raw)), id = m.toHex(Uint8Array.from(f.context.pairId));
    const own = await a4.newPresenceKey(), peer = await a4.newPresenceKey(), stranger = await a4.newPresenceKey();
    await m.putPair({ ...await m.getPair(id), secret: key, presence: { ...own, peerKey: peer.publicKey, binding: 'worker-pinned', epoch: 0 } });
    const context = { pairId: m.fromHex(id), epoch: 0, direction: 'b2a' };
    const binding = { topic: '@receiver/inbox', actorHandle: 'receiver', purpose: 'receive', topology: 'receiver-inbox', peerAccountId: 'acct_01K00000000000000000000000' };
    const handle = await m.createAlertChannel(context, { providerBinding: binding });
    const practice = await m.storeIncomingAlert(handle, key, await m.sealCircleAlert(key, context,
      { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true }));
    await m.verifyAlertChannel(handle, { inboxId: practice.id });
    await push.pushTransaction(s => {
      s.put('alertPush', { id: 'state', enabled: true, revision: m.sharing.state().revision });
      s.put('alertPush', { id: handle.id, enabled: true, generation: handle.generation, revision: m.sharing.state().revision });
    });
    const notices = [], registration = { async showNotification(title, options) {
      const rows = await listPresence(id); if (rows.length !== 1) throw new Error('not durably committed');
      notices.push({ title, body: options.body });
    } };
    const event = a4.newPresenceQuestion({ kind: 'money', practice: true });
    const message = async signer => ({ ...await m.publicationFor({ operationId: crypto.randomUUID(), queued: event.created, expires: event.expires,
      envelope: await a4.sealPresence(key, signer, context, event) }, binding), event: 'message' });
    const wrong = await push.handleAlertPush(JSON.stringify(await message(stranger.privateKey)), registration);
    const before = (await listPresence(id)).length;
    const value = await message(peer.privateKey), accepted = await push.handleAlertPush(JSON.stringify(value), registration);
    const duplicate = await push.handleAlertPush(JSON.stringify(value), registration);
    await push.disablePushRecords();
    const stopped = await push.handleAlertPush(JSON.stringify(await message(peer.privateKey)), registration);
    return { wrong, before, accepted, duplicate, stopped, notices, checks: await listPresence(id) };
  }, f);
  expect(result).toMatchObject({ wrong: false, before: 0, accepted: true, duplicate: false, stopped: false });
  expect(result.notices).toEqual([{ title: 'Open P2PMFA', body: 'Open the app to check a new alert.' }]);
  expect(result.checks).toHaveLength(1); expect(result.checks[0]).toMatchObject({ state: 'waiting', kind: 'money', side: 'incoming' });
});


test('stopping background alerts without PushManager still disables saved registrations and closes notices', async ({ page }) => {
  await loadMailbox(page);
  const result = await page.evaluate(async () => {
    const push = await import('/js/push-inbox.js');
    await push.pushTransaction(s => {
      s.put('alertPush', { id: 'state', enabled: true });
      s.put('alertPush', { id: 'old-device', enabled: true });
    });
    let closed = false;
    await push.stopWorkerPush({ getNotifications: async () => [{ close() { closed = true; } }] });
    return { closed, records: await push.pushTransaction(s => [...s.tables.alertPush.values()]) };
  });
  expect(result.closed).toBe(true);
  expect(result.records.every(row => row.enabled === false)).toBe(true);
  expect(result.records.find(row => row.id === 'old-device').status).toBe('stopped');
});
