import { expect, test } from '@playwright/test';
import { inboxFixture, loadMailbox } from './mailbox-helpers.js';

test('outbox dispatch, lost-reply reconciliation after reload and inbox polling deduplicate cleanly', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await loadMailbox(page);
    const fixture = await inboxFixture(page);
    const operationId = 'd1111111-1111-4111-8111-111111111111';

    // Run a lost-reply publish against an in-memory SubEtha transport, keeping the stored message.
    const first = await page.evaluate(async ({ f, operationId }) => {
      const m = window.mailbox, opts = { now: () => f.now };
      const secret = await m.importSecret(Uint8Array.from(f.raw));
      const row = await m.queueOutgoingAlert(f.handle, secret,
        { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true }, { operationId, ...opts });
      const stored = [];
      const statement = structuredClone(m.DISCLOSURES.find(item => item.feature === 'circle-alerts'));
      statement.panel.modes = ['own-account'];
      const values = new Map();
      const controls = m.createSharingControls({
        statements: [statement], events: new EventTarget(),
        storage: { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) },
        record: async () => {},
      });
      controls.allow('circle-alerts', 'own-account', controls.state().revision);
      const adapter = m.createSubethaAdapter({ topic: '@owner/alerts', actorHandle: 'owner' }, {
        controls, authorize: async () => 'Bearer test',
        transport: async (url, init) => {
          if (url.endsWith('/v1/whoami')) return Response.json({ handle: 'owner' });
          if (init.method === 'POST') {
            stored.push({ ...JSON.parse(init.body), event: 'message' });
            throw new Error('Invented lost reply');
          }
          return new Response(stored.map(x => JSON.stringify(x)).join('\n'), { headers: { 'Content-Type': 'application/x-ndjson' } });
        },
      });
      let err = null;
      try { await m.dispatchOutgoingAlert(f.handle, row.id, adapter, { signal: new AbortController().signal, ...opts }); }
      catch (e) { err = e.message; }
      const outbox = await m.listAlertOutbox(opts);
      const secondDispatch = await m.dispatchOutgoingAlert(f.handle, row.id, adapter, { signal: new AbortController().signal, ...opts });
      return { err, row, outbox, secondDispatch, stored };
    }, { f: fixture, operationId });

    expect(first.err).toBe('Invented lost reply');
    expect(first.secondDispatch).toBeNull();
    expect(first.outbox).toHaveLength(1);
    expect(first.outbox[0]).toMatchObject({ id: first.row.id, state: 'unconfirmed', receiptId: null });
    expect(first.stored).toHaveLength(1);

    // Reload the tab, reconcile without POSTing again, then poll into a reader inbox and deduplicate.
    await page.reload();
    await loadMailbox(page);
    const after = await page.evaluate(async ({ f, rowId, stored }) => {
      const m = window.mailbox, opts = { now: () => f.now };
      const statement = structuredClone(m.DISCLOSURES.find(item => item.feature === 'circle-alerts'));
      statement.panel.modes = ['own-account'];
      const values = new Map();
      const controls = m.createSharingControls({
        statements: [statement], events: new EventTarget(),
        storage: { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) },
        record: async () => {},
      });
      controls.allow('circle-alerts', 'own-account', controls.state().revision);
      let posts = 0;
      const makeTransport = handle => async (url, init) => {
        if (url.endsWith('/v1/whoami')) return Response.json({ handle });
        if (init.method === 'POST') { posts += 1; throw new Error('Reconcile must never POST'); }
        const ndjson = [
          { event: 'open', topic: '@owner/alerts' },
          ...stored,
          { id: '01JBAD00000000000000000000', topic: '@owner/alerts', event: 'message', message: '{"bad":true}' },
        ].map(x => JSON.stringify(x)).join('\n');
        return new Response(ndjson, { headers: { 'Content-Type': 'application/x-ndjson' } });
      };
      const sender = m.createSubethaAdapter({ topic: '@owner/alerts', actorHandle: 'owner' }, {
        controls, authorize: async () => 'Bearer test', transport: makeTransport('owner'),
      });
      const reconciled = await m.reconcileOutgoingAlert(f.handle, rowId, sender, { signal: new AbortController().signal, ...opts });
      const repeat = await m.reconcileOutgoingAlert(f.handle, rowId, sender, { signal: new AbortController().signal, ...opts });
      const outbox = await m.listAlertOutbox(opts);

      const secret = await m.importSecret(Uint8Array.from(f.raw));
      const reader = m.createSubethaAdapter({ topic: '@owner/alerts', actorHandle: 'reader' }, {
        controls, authorize: async () => 'Bearer reader-token', transport: makeTransport('reader'),
      });
      const poll1 = await m.receiveIncomingAlerts(f.handle, secret, reader, { signal: new AbortController().signal, ...opts });
      const poll2 = await m.receiveIncomingAlerts(f.handle, secret, reader, { signal: new AbortController().signal, ...opts });
      const inbox = await m.listAlertInbox(f.handle, opts);
      const opened = await m.openInboxAlert(f.handle, inbox[0].id, secret, opts);
      return { posts, reconciled, repeat, outbox, poll1, poll2, inbox, opened };
    }, { f: fixture, rowId: first.row.id, stored: first.stored });

    expect(after.posts).toBe(0);
    expect(after.reconciled).toMatchObject({ outcome: 'delivered', receiptId: first.stored[0].id });
    expect(after.repeat).toMatchObject({ outcome: 'delivered', receiptId: first.stored[0].id, alreadyConfirmed: true });
    expect(after.outbox[0]).toMatchObject({ state: 'delivered', receiptId: first.stored[0].id });
    expect(after.poll1.received).toHaveLength(1);
    expect(after.poll1.rejected).toBe(1);
    expect(after.poll1.duplicates).toBe(0);
    expect(after.poll2.received).toHaveLength(0);
    expect(after.poll2.duplicates).toBe(1);
    expect(after.poll2.rejected).toBe(1);
    expect(after.inbox).toHaveLength(1);
    expect(after.opened).toMatchObject({ reason: 'asked-to-wait', practice: true });
  } finally { await context.close(); }
});

test('stopping sharing or closing a channel during dispatch fences late receipts and fails receive closed', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const a = await context.newPage(), b = await context.newPage();
    await loadMailbox(a); await loadMailbox(b);
    const fixture = await inboxFixture(a);

    const result = await a.evaluate(async ({ f }) => {
      const m = window.mailbox, opts = { now: () => f.now };
      const secret = await m.importSecret(Uint8Array.from(f.raw));
      const row = await m.queueOutgoingAlert(f.handle, secret,
        { created: f.now, expires: f.now + 600, reason: 'check-failed', practice: false },
        { operationId: 'd2222222-2222-4222-8222-222222222222', ...opts });
      let finishPublish;
      const started = new Promise(resolve => {
        window.__adapter = {
          async publish() {
            resolve();
            return new Promise(done => { finishPublish = done; });
          },
        };
      });
      const pending = m.dispatchOutgoingAlert(f.handle, row.id, window.__adapter, { signal: new AbortController().signal, ...opts });
      await started;
      // Simulate another tab revoking sharing before the late publish receipt arrives.
      m.sharing.stopAll();
      finishPublish({ outcome: 'delivered', receiptId: '01JLATE0000000000000000000' });
      let dispatchError = null;
      try { await pending; } catch (e) { dispatchError = e.message; }
      const outbox = await m.listAlertOutbox(opts);

      let receiveError = null;
      try {
        await m.receiveIncomingAlerts(f.handle, secret, { poll: async () => [{ id: '1', envelope: f.envelope }] }, { signal: new AbortController().signal, ...opts });
      } catch (e) { receiveError = e.message; }
      return { dispatchError, outbox, receiveError };
    }, { f: fixture });

    expect(result.dispatchError).toMatch(/Sharing settings changed/);
    expect(result.outbox[0]).toMatchObject({ state: 'unconfirmed', cancelled: true, receiptId: null });
    expect(result.receiveError).toMatch(/Sharing settings changed/);
  } finally { await context.close(); }
});
