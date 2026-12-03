/** Invented encrypted S2 fixture for the real local Workers, never production consent. */
import assert from 'node:assert/strict';
import { newPairingKeys, finishPairing, importSecret } from '../app/js/core/protocol.js';
import { receiveCircleAlert, sealCircleAlert } from '../app/js/core/circle-alert.js';

export async function prepareEncryptedReminder() {
  // Two actual pairing roles derive their own secret independently. Only ciphertext will
  // enter Cronly; opening keys and the replay set remain in this local test process.
  const a = await newPairingKeys(), b = await newPairingKeys();
  const common = { pubA: a.pub, nonceA: a.nonce, pubB: b.pub, nonceB: b.nonce };
  const sender = await finishPairing({ role: 'a', privateKey: a.privateKey, ...common });
  const recipient = await finishPairing({ role: 'b', privateKey: b.privateKey, ...common });
  assert.deepEqual(sender.confirm, recipient.confirm);
  assert.deepEqual(sender.pairId, recipient.pairId);
  const context = { pairId: recipient.pairId, epoch: 0, direction: 'a2b' };
  const created = Math.floor(Date.now() / 1000);
  const event = { created, expires: created + 600, reason: 'asked-to-wait', practice: true };
  const envelope = await sealCircleAlert(sender.secret, context, event);
  const unrelated = await importSecret(crypto.getRandomValues(new Uint8Array(32)));
  const seen = new Set();
  // Deliberately in-memory test storage. This checkpoint does not implement a durable app inbox.
  const claim = async id => { if (seen.has(id)) return false; seen.add(id); return true; };
  return {
    envelope,
    outgoing: { operationId: crypto.randomUUID(), queued: created, expires: event.expires, envelope },
    async verifyReceived(received) {
      assert.equal(received, envelope, 'The services must preserve the exact encrypted envelope');
      await assert.rejects(receiveCircleAlert(unrelated, context, received, { claim }));
      await assert.rejects(receiveCircleAlert(recipient.secret, { ...context, direction: 'b2a' }, received, { claim }));
      assert.equal(seen.size, 0, 'An invalid alert must not consume a replay id');
      const opened = await receiveCircleAlert(recipient.secret, context, received, { claim });
      assert.deepEqual(opened, { ...event, id: opened.id });
      await assert.rejects(receiveCircleAlert(recipient.secret, context, received, { claim }), /already received/);
      assert.equal(seen.size, 1);
    },
  };
}

/** A4-sized envelope through the actual scoped DBA/SubEtha transport. */
export async function prepareSignedPractice() {
  const { newPresenceKey, sealPresence, receivePresence, newPresenceQuestion } = await import('../app/js/core/presence.js');
  const secret = await importSecret(crypto.getRandomValues(new Uint8Array(32)));
  const sender = await newPresenceKey(), unrelated = await newPresenceKey();
  const context = { pairId: crypto.getRandomValues(new Uint8Array(16)), epoch: 0, direction: 'a2b' };
  const event = newPresenceQuestion({ kind: 'money', practice: true });
  const envelope = await sealPresence(secret, sender.privateKey, context, event), seen = new Set();
  const claim = async id => { if (seen.has(id)) return false; seen.add(id); return true; };
  return {
    outgoing: { operationId: crypto.randomUUID(), queued: event.created, expires: event.expires, envelope },
    async verifyReceived(received) {
      assert.equal(received, envelope);
      await assert.rejects(receivePresence(secret, unrelated.publicKey, context, received, { claim }));
      await assert.rejects(receivePresence(secret, sender.publicKey, { ...context, direction: 'b2a' }, received, { claim }));
      assert.equal(seen.size, 0);
      assert.equal((await receivePresence(secret, sender.publicKey, context, received, { claim })).kind, 'money');
      await assert.rejects(receivePresence(secret, sender.publicKey, context, received, { claim }), /already received/);
      assert.equal(seen.size, 1);
    },
  };
}
