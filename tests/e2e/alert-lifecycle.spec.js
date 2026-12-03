import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { inboxFixture, loadMailbox } from './mailbox-helpers.js';

test('a browser process restart preserves the unread inbox and uncertain outbox', async ({ playwright, browserName }) => {
  const profile = await mkdtemp(join(tmpdir(), 'p2pmfa-mailbox-'));
  let context;
  try {
    const launch = () => playwright[browserName].launchPersistentContext(profile, { baseURL: 'http://localhost:8710' });
    context = await launch();
    const page = await context.newPage(); await loadMailbox(page); const fixture = await inboxFixture(page);
    const saved = await page.evaluate(async f => {
      const m = window.mailbox, opts = { now: () => f.now }, key = await m.importSecret(Uint8Array.from(f.raw));
      const inbox = await m.storeIncomingAlert(f.handle, key, f.envelope, opts);
      const outbox = await m.queueOutgoingAlert(f.handle, key, { created: f.now, expires: f.now + 600, reason: 'check-failed', practice: true }, { ...opts, operationId: crypto.randomUUID() });
      const attempt = await m.beginOutgoingAttempt(f.handle, outbox.id, opts);
      return { inbox, attempt };
    }, fixture);
    await context.close(); context = null;
    context = await launch();
    const reopened = await context.newPage(); await loadMailbox(reopened);
    const result = await reopened.evaluate(async ({ f, saved }) => {
      const m = window.mailbox, opts = { now: () => f.now }, key = await m.importSecret(Uint8Array.from(f.raw));
      let replayRejected = false;
      try { await m.storeIncomingAlert(f.handle, key, f.envelope, opts); } catch { replayRejected = true; }
      return {
        inbox: await m.listAlertInbox(f.handle, opts), event: await m.openInboxAlert(f.handle, saved.inbox.id, key, opts),
        outbox: await m.listAlertOutbox(opts), retry: await m.beginOutgoingAttempt(f.handle, saved.attempt.id, opts), replayRejected,
      };
    }, { f: fixture, saved });
    expect(result.inbox).toHaveLength(1); expect(result.inbox[0].read).toBe(false);
    expect(result.event.practice).toBe(true); expect(result.outbox).toEqual([saved.attempt]);
    expect(result.retry).toBeNull(); expect(result.replayRejected).toBe(true);
  } finally { await context?.close(); await rm(profile, { recursive: true, force: true }); }
});

test('stop in another tab revokes old bindings and unsent work while local inbox content stays readable', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const a = await context.newPage(), b = await context.newPage(); await loadMailbox(a); await loadMailbox(b);
    const fixture = await inboxFixture(a);
    const saved = await a.evaluate(async f => {
      const m = window.mailbox, opts = { now: () => f.now }, key = await m.importSecret(Uint8Array.from(f.raw));
      const inbox = await m.storeIncomingAlert(f.handle, key, f.envelope, opts);
      const create = reason => m.queueOutgoingAlert(f.handle, key, { created: f.now, expires: f.now + 600, reason, practice: true }, { ...opts, operationId: crypto.randomUUID() });
      const queued = await create('asked-to-wait'), unknown = await create('check-failed');
      const attempt = await m.beginOutgoingAttempt(f.handle, unknown.id, opts);
      return { inbox, queued, attempt };
    }, fixture);
    await b.goto('/#/disclosures');
    await b.getByTestId('sharing-stop').click();
    const result = await a.evaluate(async ({ f, saved }) => {
      const m = window.mailbox, opts = { now: () => f.now }, key = await m.importSecret(Uint8Array.from(f.raw));
      let beginRejected = false, incomingRejected = false, lateReceiptRejected = false;
      try { await m.beginOutgoingAttempt(f.handle, saved.queued.id, opts); } catch { beginRejected = true; }
      try { await m.storeIncomingAlert(f.handle, key, f.envelope, opts); } catch { incomingRejected = true; }
      try { await m.reconcileOutgoingAttempt(f.handle, saved.attempt.id, saved.attempt.attempt, { outcome: 'delivered', receiptId: 'late-after-stop' }, opts); } catch { lateReceiptRejected = true; }
      const event = await m.openInboxAlert(f.handle, saved.inbox.id, key, opts);
      const rows = await m.listAlertOutbox(opts);
      // New local setup is possible, but never transfers old queued work or grants consent.
      const next = await m.createAlertChannel({ ...f.context, pairId: Uint8Array.from(f.context.pairId) }, opts);
      let transferred = false;
      try { transferred = Boolean(await m.beginOutgoingAttempt(next, saved.queued.id, opts)); } catch { /* No old work can transfer. */ }
      return { beginRejected, incomingRejected, lateReceiptRejected, event, rows, transferred };
    }, { f: fixture, saved });
    expect(result).toMatchObject({ beginRejected: true, incomingRejected: true, lateReceiptRejected: true, transferred: false });
    expect(result.event.practice).toBe(true);
    expect(result.rows.find(row => row.id === saved.queued.id)).toMatchObject({ state: 'cancelled', cancelled: true });
    expect(result.rows.find(row => row.id === saved.attempt.id)).toMatchObject({ state: 'unconfirmed', cancelled: true });
  } finally { await context.close(); }
});

test('a full inbox rejects new receipt instead of losing live content or replay protection', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const result = await page.evaluate(async f => {
    const m = window.mailbox, opts = { now: () => f.now }, key = await m.importSecret(Uint8Array.from(f.raw));
    const ctx = { ...f.context, pairId: Uint8Array.from(f.context.pairId) };
    const event = { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true };
    for (let n = 0; n < m.ALERT_INBOX_LIMIT; n++) {
      await m.storeIncomingAlert(f.handle, key, await m.sealCircleAlert(key, ctx, event), opts);
    }
    const overflow = await m.sealCircleAlert(key, ctx, event);
    let rejected = false, replayRejected = false;
    try { await m.storeIncomingAlert(f.handle, key, overflow, opts); } catch { rejected = true; }
    const before = await m.listAlertInbox(f.handle, opts);
    await m.dismissInboxAlert(f.handle, before[0].id, opts);
    const accepted = await m.storeIncomingAlert(f.handle, key, overflow, opts);
    try { await m.storeIncomingAlert(f.handle, key, before[0].envelope, opts); } catch { replayRejected = true; }
    return { rejected, replayRejected, before: before.length, after: (await m.listAlertInbox(f.handle, opts)).length, accepted, limit: m.ALERT_INBOX_LIMIT };
  }, fixture);
  expect(result).toMatchObject({ rejected: true, replayRejected: true }); expect(result.before).toBe(result.limit); expect(result.after).toBe(result.limit);
  expect(result.accepted.event.practice).toBe(true);
});

test('outbox pressure evicts only expired terminal records and retains uncertain sends', async ({ page }) => {
  await loadMailbox(page); const fixture = await inboxFixture(page);
  const result = await page.evaluate(async f => {
    const m = window.mailbox, key = await m.importSecret(Uint8Array.from(f.raw));
    const event = { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true };
    const opts = { now: () => f.now }, operationId = crypto.randomUUID();
    const first = await m.queueOutgoingAlert(f.handle, key, event, { ...opts, operationId });
    const uncertain = await m.beginOutgoingAttempt(f.handle, first.id, opts);
    for (let n = 1; n < m.ALERT_OUTBOX_LIMIT; n++) await m.queueOutgoingAlert(f.handle, key, event, { ...opts, operationId: crypto.randomUUID() });
    let rejected = false;
    try { await m.queueOutgoingAlert(f.handle, key, event, { ...opts, operationId: crypto.randomUUID() }); } catch { rejected = true; }
    const later = { now: () => f.now + 600 };
    const next = await m.queueOutgoingAlert(f.handle, key, { ...event, created: f.now + 600, expires: f.now + 1200 }, { ...later, operationId: crypto.randomUUID() });
    const rows = await m.listAlertOutbox(later);
    return { rejected, next, rows, uncertain, limit: m.ALERT_OUTBOX_LIMIT };
  }, fixture);
  expect(result.rejected).toBe(true); expect(result.next.state).toBe('queued'); expect(result.rows).toHaveLength(result.limit);
  expect(result.rows.find(row => row.id === result.uncertain.id)).toEqual(result.uncertain);
});
