import { expect, test } from '@playwright/test';

const id = '04'.repeat(16);
async function device(browser, role) {
  const context = await browser.newContext();
  const page = await context.newPage(); await page.goto('/');
  await page.evaluate(async ({ id, role }) => {
    const s = await import('/js/store.js'), p = await import('/js/core/protocol.js');
    await s.setSetting('myName', 'Test');
    await s.putPair({ id, role, name: 'Sam', epoch: 0, trust: 'in-person', secret: await p.importSecret(new Uint8Array(32).fill(7)) });
  }, { id, role });
  await page.goto(`/#/p/${id}/presence-setup`);
  await page.getByTestId('presence-start').click();
  await expect(page.getByTestId('presence-own')).not.toHaveValue('');
  return { context, page };
}
async function modules(page) {
  await page.evaluate(async () => {
    window.m = { ...await import('/js/presence-mailbox.js'), ...await import('/js/core/presence.js'),
      ...await import('/js/store.js'), ...await import('/js/alert-storage.js'), ...await import('/js/alert-inbox.js'),
      ...await import('/js/alert-outbox.js'), ...await import('/js/core/bytes.js'), ...await import('/js/core/protocol.js') };
  });
}
async function channels(page) {
  await modules(page);
  return page.evaluate(async id => {
    const m = window.m, p = await m.getPair(id), pairId = m.fromHex(id);
    return { send: await m.createAlertChannel({ pairId, epoch: 0, direction: m.outgoing(p) }),
      receive: await m.createAlertChannel({ pairId, epoch: 0, direction: m.incoming(p) }) };
  }, id);
}
async function receive(page, handle, row) {
  return page.evaluate(async ({ handle, row, id }) => {
    const m = window.m; return m.storeIncomingAlert(handle, (await m.getPair(id)).secret, row.envelope);
  }, { handle, row, id });
}

test('trusted key comparison, separate-device signed reply, durable not-me and no-answer', async ({ browser }) => {
  const a = await device(browser, 'a'), b = await device(browser, 'b');
  try {
    const offerA = await a.page.getByTestId('presence-own').inputValue(), offerB = await b.page.getByTestId('presence-own').inputValue();
    for (const [device, offer] of [[a, offerB], [b, offerA]]) {
      await device.page.getByTestId('presence-peer').fill(offer);
      await device.page.getByTestId('presence-compare').click();
    }
    await expect(a.page.getByTestId('presence-words')).toHaveText(await b.page.getByTestId('presence-words').textContent());
    for (const device of [a, b]) {
      await device.page.getByTestId('presence-agreed').check(); await device.page.getByTestId('presence-save').click();
      await expect(device.page.getByTestId('presence-comparison')).toContainText('Signing keys saved');
    }
    const ca = await channels(a.page), cb = await channels(b.page);
    const question = await a.page.evaluate(async handle => window.m.queuePresence(handle,
      { kind: 'money', practice: true, operationId: crypto.randomUUID() }), ca.send);
    await receive(b.page, cb.receive, question);
    const request = await b.page.evaluate(async id => (await window.m.listPresence(id))[0], id);
    const yes = await b.page.evaluate(async ({ handle, requestId }) => window.m.queuePresence(handle,
      { requestId, decision: 'yes', operationId: crypto.randomUUID() }), { handle: cb.send, requestId: request.id });
    await receive(a.page, ca.receive, yes);
    expect(await a.page.evaluate(async id => (await window.m.listPresence(id))[0].state, id)).toBe('yes');
    const no = await b.page.evaluate(async ({ handle, requestId }) => window.m.queuePresence(handle,
      { requestId, decision: 'not-me', operationId: crypto.randomUUID() }), { handle: cb.send, requestId: request.id });
    await receive(a.page, ca.receive, no);
    expect(await b.page.evaluate(async ({ handle, id }) => window.m.beginOutgoingAttempt(handle, id), { handle: cb.send, id: yes.id })).toBeNull();
    // Correctly signed later yes, including the correct digest, cannot undo not-me.
    const late = await b.page.evaluate(async ({ id, request }) => {
      const m = window.m, p = await m.getPair(id), created = Math.floor(Date.now() / 1000);
      return { envelope: await m.sealPresence(p.secret, p.presence.privateKey, { pairId: m.fromHex(id), epoch: 0, direction: 'b2a' },
        { phase: 'answer', id: m.newPresenceQuestion({ kind: 'money', created }).id, created, expires: request.expires,
          kind: 'money', practice: true, requestId: request.eventId, requestDigest: request.digest, decision: 'yes' }) };
    }, { id, request });
    await expect(receive(a.page, ca.receive, late)).rejects.toThrow('does not match');
    await a.page.reload(); await modules(a.page);
    expect(await a.page.evaluate(async id => (await window.m.listPresence(id))[0].state, id)).toBe('not-me');
    const unanswered = await a.page.evaluate(async handle => window.m.queuePresence(handle,
      { kind: 'pickup', operationId: crypto.randomUUID() }), ca.send);
    const ended = await a.page.evaluate(async ({ id, expires }) => window.m.alertTransaction(state => {
      return [...state.tables.presence.values()].find(row => row.pairId === id && row.kind === 'pickup').state;
    }, () => expires), { id, expires: unanswered.expires });
    expect(ended).toBe('no-answer');
  } finally { await a.context.close(); await b.context.close(); }
});

test('replacing signing keys retires routes and rejects crypto completed after replacement', async ({ browser }) => {
  const a = await device(browser, 'a');
  try {
    await modules(a.page);
    const result = await a.page.evaluate(async id => {
      const m = window.m, p = await m.getPair(id), peer = await m.newPresenceKey();
      const context = { pairId: m.fromHex(id), epoch: 0, direction: 'b2a' };
      const candidate = await m.inspectPresenceOffer(id, await m.makePresenceOffer(p.secret, context, peer.publicKey));
      await m.confirmPresenceSetup(id, candidate);
      const send = await m.createAlertChannel({ ...context, direction: 'a2b' });
      const receive = await m.createAlertChannel(context);
      const envelope = await m.sealPresence(p.secret, peer.privateKey, context, m.newPresenceQuestion({ kind: 'secret' }));
      const original = crypto.subtle.verify.bind(crypto.subtle);
      let resume, started; const waiting = new Promise(resolve => { started = resolve; });
      crypto.subtle.verify = async (...args) => {
        const value = await original(...args); started(); await new Promise(resolve => { resume = resolve; }); return value;
      };
      const pending = m.storeIncomingAlert(receive, p.secret, envelope).then(() => 'accepted', () => 'rejected');
      await waiting;
      // Storage change uses the same atomic retirement path as explicit setup confirmation.
      const current = await m.getPair(id);
      await m.putPair({ ...current, presence: { ...current.presence, binding: crypto.randomUUID() } });
      resume(); const outcome = await pending; crypto.subtle.verify = original;
      let closed = false; try { await m.readAlertChannel(send); } catch { closed = true; }
      return { outcome, closed, checks: await m.listPresence(id) };
    }, id);
    expect(result).toEqual({ outcome: 'rejected', closed: true, checks: [] });
  } finally { await a.context.close(); }
});
