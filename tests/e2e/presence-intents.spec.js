import { expect, test } from '@playwright/test';
import { signedFixture, incomingQuestion, peerAnswer } from './signed-check-helpers.js';

const queue = (page, f, intent) => page.evaluate(async ({ f, intent }) => (await import('/js/presence-intents.js'))
  .queuePresenceIntent(f.send, { ...intent, signal: new AbortController().signal }), { f, intent });

test('pending signed questions share one durable envelope across tabs and only one dispatch claim', async ({ page, context }) => {
  const f = await signedFixture(page), other = await context.newPage(); await other.goto('/');
  const rows = await Promise.all([queue(page, f, { kind: 'money' }), queue(other, f, { kind: 'money' })]);
  expect(rows[0]).toEqual(rows[1]);
  const claims = await Promise.all([page, other].map(p => p.evaluate(async ({ f, row }) =>
    (await import('/js/alert-outbox.js')).beginOutgoingAttempt(f.send, row.id), { f, row: rows[0] })));
  expect(claims.filter(Boolean)).toHaveLength(1);
  expect(await queue(other, f, { kind: 'money' })).toMatchObject({ id: rows[0].id, state: 'unconfirmed' });
  await other.close();
});

for (const state of ['queued', 'unconfirmed']) test(`not-me supersedes ${state} Yes without repeating its message or changing back`, async ({ page }) => {
  const f = await signedFixture(page), request = await incomingQuestion(page, f, { practice: true });
  const yes = await queue(page, f, { requestId: request.id, decision: 'yes' });
  if (state === 'unconfirmed') await page.evaluate(async ({ f, yes }) => (await import('/js/alert-outbox.js')).beginOutgoingAttempt(f.send, yes.id), { f, yes });
  const no = await queue(page, f, { requestId: request.id, decision: 'not-me' });
  const repeated = await queue(page, f, { requestId: request.id, decision: 'not-me' });
  expect(repeated).toEqual(no); expect(no.id).not.toBe(yes.id);
  const result = await page.evaluate(async ({ f, request, yes, no }) => {
    const a = await import('/js/alert-storage.js'), o = await import('/js/alert-outbox.js'), m = await import('/js/presence-mailbox.js');
    const p = await import('/js/core/presence.js'), pair = await (await import('/js/store.js')).getPair(f.pairId);
    const event = await p.receivePresence(pair.secret, window.signedOwnPublic, a.channelContext(await a.readAlertChannel(f.send)), no.envelope, { claim: async () => true });
    let refused;
    try { await m.queuePresence(f.send, { requestId: request.id, decision: 'yes', operationId: crypto.randomUUID() }); } catch (e) { refused = e.message; }
    return { event, refused, question: (await m.listPresence(f.pairId)).find(row => row.id === request.id),
      yes: (await o.listAlertOutbox()).find(row => row.id === yes.id) };
  }, { f, request, yes, no });
  expect(result.question.state).toBe('not-me'); expect(result.refused).toContain('no longer waiting');
  expect(result.event).toMatchObject({ phase: 'answer', decision: 'not-me', kind: 'money', practice: true });
  expect(result.yes.state).toBe(state === 'queued' ? 'cancelled' : 'unconfirmed');
});

test('a fresh question after an answer has a different event and cannot inherit the earlier Yes', async ({ page }) => {
  const f = await signedFixture(page), first = await queue(page, f, { kind: 'money' });
  await page.evaluate(async ({ f, row }) => {
    const o = await import('/js/alert-outbox.js'), claim = await o.beginOutgoingAttempt(f.send, row.id);
    await o.reconcileOutgoingAttempt(f.send, row.id, claim.attempt, { outcome: 'delivered', receiptId: 'test-service-receipt' });
  }, { f, row: first });
  await peerAnswer(page, f, first.questionId);
  const next = await queue(page, f, { kind: 'money' });
  expect(next.questionId).not.toBe(first.questionId); expect(next.operationId).not.toBe(first.operationId);
  const states = await page.evaluate(async f => (await import('/js/presence-mailbox.js')).listPresence(f.pairId), f);
  expect(states.find(row => row.id === next.questionId).state).toBe('pending');
  expect(states.find(row => row.id === first.questionId).state).toBe('yes');
});

test('aborting signing preserves only a reservation and never commits a late question', async ({ page }) => {
  const f = await signedFixture(page);
  const result = await page.evaluate(async f => {
    const m = await import('/js/presence-intents.js'), a = await import('/js/alert-storage.js'), p = await import('/js/presence-mailbox.js');
    const controller = new AbortController(), sign = crypto.subtle.sign.bind(crypto.subtle);
    let release, started; const ready = new Promise(resolve => { started = resolve; });
    crypto.subtle.sign = async (...args) => { const bytes = await sign(...args); started(); await new Promise(resolve => { release = resolve; }); return bytes; };
    const pending = m.queuePresenceIntent(f.send, { kind: 'secret', signal: controller.signal }).then(() => 'unexpected', e => e.name);
    await ready; controller.abort(); release(); const outcome = await pending; crypto.subtle.sign = sign;
    const before = await p.listPresence(f.pairId), reserved = await a.alertTransaction(state => [...state.tables.alertMeta.values()].find(row => row.id.startsWith('presence-intent:')));
    const next = await m.queuePresenceIntent(f.send, { kind: 'secret', signal: new AbortController().signal });
    return { outcome, before, operationId: reserved.operationId, next };
  }, f);
  expect(result.outcome).toBe('AbortError'); expect(result.before).toEqual([]); expect(result.next.operationId).toBe(result.operationId);
});

test('a failed intent reservation commits no signed question or outgoing message', async ({ page }) => {
  const f = await signedFixture(page);
  const result = await page.evaluate(async f => {
    const m = await import('/js/presence-intents.js'), p = await import('/js/presence-mailbox.js');
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value) {
      if (this.name === 'alertMeta' && value.id.startsWith('presence-intent:')) throw new Error('Invented signed-intent write failure');
      return put.apply(this, arguments);
    };
    let error;
    try { await m.queuePresenceIntent(f.send, { kind: 'money', signal: new AbortController().signal }); } catch (e) { error = e.message; }
    finally { IDBObjectStore.prototype.put = put; }
    return { error, checks: await p.listPresence(f.pairId), messages: await m.listPresenceMessages(f.pairId) };
  }, f);
  expect(result.error).toContain('Invented signed-intent write failure'); expect(result.checks).toEqual([]); expect(result.messages).toEqual([]);
});
