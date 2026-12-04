import { expect } from '@playwright/test';

export const pairId = '05'.repeat(16);

export async function signedFixture(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/'); await expect(page.getByTestId('my-name')).toBeVisible();
  return page.evaluate(async pairId => {
    const s = await import('/js/store.js'), a = await import('/js/alert-storage.js'), o = await import('/js/alert-outbox.js');
    const i = await import('/js/alert-inbox.js'), c = await import('/js/core/circle-alert.js'), p = await import('/js/core/presence.js');
    const secret = await (await import('/js/core/protocol.js')).importSecret(new Uint8Array(32).fill(7));
    const own = await p.newPresenceKey(), peer = await p.newPresenceKey(), created = a.alertNow();
    window.signedPeerPrivate = peer.privateKey; window.signedOwnPublic = own.publicKey;
    await s.setSetting('myName', 'Pat');
    await s.putPair({ id: pairId, name: 'Sam', role: 'a', epoch: 0, trust: 'in-person', secret,
      presence: { binding: crypto.randomUUID(), epoch: 0, privateKey: own.privateKey, publicKey: own.publicKey, peerKey: peer.publicKey } });
    const ctx = { pairId: new Uint8Array(16).fill(5), epoch: 0, direction: 'a2b' };
    const send = await a.createAlertChannel(ctx, { providerBinding: { topic: '@sender/alerts', actorHandle: 'sender', purpose: 'send', readerAccountId: 'acct_01K00000000000000000000000' } });
    const practice = await o.queueOutgoingAlert(send, secret, { created, expires: created + 600, reason: 'asked-to-wait', practice: true }, { operationId: crypto.randomUUID() });
    const attempt = await o.beginOutgoingAttempt(send, practice.id), receiptId = '01K00000000000000000000000';
    await o.reconcileOutgoingAttempt(send, practice.id, attempt.attempt, { outcome: 'delivered', receiptId });
    await a.verifyAlertChannel(send, { receiptId });
    const receive = await a.createAlertChannel({ ...ctx, direction: 'b2a' }, { providerBinding: { topic: '@peer/alerts', actorHandle: 'sender', purpose: 'receive' } });
    const incoming = await i.storeIncomingAlert(receive, secret, await c.sealCircleAlert(secret, { ...ctx, direction: 'b2a' },
      { created, expires: created + 600, reason: 'asked-to-wait', practice: true }));
    await a.verifyAlertChannel(receive, { inboxId: incoming.id });
    return { pairId, send, receive };
  }, pairId);
}

export async function incomingQuestion(page, f, { kind = 'money', practice = false } = {}) {
  return page.evaluate(async ({ f, kind, practice }) => {
    const s = await import('/js/store.js'), a = await import('/js/alert-storage.js'), i = await import('/js/alert-inbox.js');
    const p = await import('/js/core/presence.js'), m = await import('/js/presence-mailbox.js'), pair = await s.getPair(f.pairId);
    const context = a.channelContext(await a.readAlertChannel(f.receive));
    const envelope = await p.sealPresence(pair.secret, window.signedPeerPrivate, context, p.newPresenceQuestion({ kind, practice }));
    const inbox = await i.storeIncomingAlert(f.receive, pair.secret, envelope);
    return { ...(await m.listPresence(f.pairId)).find(row => row.side === 'incoming'), inboxId: inbox.id };
  }, { f, kind, practice });
}

export async function peerAnswer(page, f, questionId, decision = 'yes') {
  return page.evaluate(async ({ f, questionId, decision }) => {
    const s = await import('/js/store.js'), a = await import('/js/alert-storage.js'), i = await import('/js/alert-inbox.js');
    const p = await import('/js/core/presence.js'), m = await import('/js/presence-mailbox.js'), pair = await s.getPair(f.pairId);
    const request = (await m.listPresence(f.pairId)).find(row => row.id === questionId), created = a.alertNow();
    const envelope = await p.sealPresence(pair.secret, window.signedPeerPrivate, a.channelContext(await a.readAlertChannel(f.receive)), {
      phase: 'answer', id: p.newPresenceQuestion({ kind: request.kind, created }).id, kind: request.kind, practice: request.practice,
      created, expires: request.expires, requestId: request.eventId, requestDigest: request.digest, decision,
    });
    return i.storeIncomingAlert(f.receive, pair.secret, envelope);
  }, { f, questionId, decision });
}
