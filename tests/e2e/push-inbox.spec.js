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
