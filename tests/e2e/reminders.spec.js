import { expect, test } from '@playwright/test';
import { setupReminders, reminderService, connectReminders, quoteReminder, pairId } from './reminder-helpers.js';

test('explicit Cronly setup schedules one encrypted practice, recovers a lost reply after reload and confirms cancellation', async ({ page, context }) => {
  const service = reminderService(); service.lose = true;
  await setupReminders(page, context, service);
  expect(service.requests).toHaveLength(0);
  await page.getByTestId('reminder-connect').click();
  await expect(page.getByTestId('reminder-status')).toContainText('Read and agree');
  expect(service.requests).toHaveLength(0);
  await connectReminders(page); await quoteReminder(page);
  expect(service.posts).toBe(0);
  await expect(page.getByTestId('reminder-price')).toContainText('$0.000100');
  await page.getByTestId('reminder-schedule').click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('Outcome unconfirmed');
  expect(service.posts).toBe(1);
  const publication = JSON.parse(service.input.subetha_message);
  expect(publication).toMatchObject({ topic: '@sender/alerts', route: { mode: 'any', allow: ['ws', 'sse', 'poll'] } });
  expect(service.input.subetha_message).not.toContain('Sam');
  const event = await page.evaluate(async ({ publication, pairId }) => {
    const { receiveCircleAlert } = await import('/js/core/circle-alert.js');
    const { getPair } = await import('/js/store.js');
    return receiveCircleAlert((await getPair(pairId)).secret, { pairId: new Uint8Array(16).fill(3), epoch: 0, direction: 'a2b' }, publication.message,
      { claim: async () => true, now: () => publication.time });
  }, { publication, pairId });
  expect(event).toMatchObject({ practice: true, created: publication.time, expires: publication.expires });
  await page.getByTestId('reminder-schedule').click(); expect(service.posts).toBe(1);
  await page.reload(); await connectReminders(page);
  await page.getByRole('button', { name: 'Check this saved reminder', exact: true }).click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('Scheduled by Cronly');
  expect(service.posts).toBe(1);
  await page.getByRole('button', { name: 'I agree to this price: cancel this reminder', exact: true }).click();
  await expect(page.getByTestId('reminder-status')).toContainText('Review the cancellation price first');
  expect(service.deletes).toBe(0);
  await page.getByRole('button', { name: 'Check cancellation price', exact: true }).click();
  await expect(page.getByTestId('reminder-status')).toContainText('Cancellation: $0.000100');
  service.loseDelete = true;
  await page.getByRole('button', { name: 'I agree to this price: cancel this reminder', exact: true }).click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('Cancellation unconfirmed');
  await page.getByRole('button', { name: 'Check this saved reminder', exact: true }).click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('Cancellation confirmed');
  expect(service.deletes).toBe(1); expect(service.posts).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('reminders-mobile.png'), fullPage: true });
});

test('changed job/account or pair prevents dispatch; later receipt substitutions remain unconfirmed', async ({ page, context }) => {
  const service = reminderService(); service.unsafe = true;
  await setupReminders(page, context, service);
  await page.getByTestId('reminder-consent').check(); await page.getByTestId('reminder-trusted').check();
  await page.getByTestId('reminder-connect').click();
  await expect(page.getByTestId('reminder-status')).toContainText('dedicated encrypted reminder settings');
  expect(service.posts).toBe(0);
  service.unsafe = false; await connectReminders(page); await quoteReminder(page);
  service.quoteChanged = true;
  await page.getByTestId('reminder-quote').click();
  await expect(page.getByTestId('reminder-status')).toContainText('definition changed');
  expect(service.posts).toBe(0);
  service.quoteChanged = false; await quoteReminder(page);
  service.account = 'another-account';
  await page.getByTestId('reminder-schedule').click();
  await expect(page.getByTestId('reminder-status')).toContainText('account was not confirmed or changed');
  expect(service.posts).toBe(0);
  service.account = 'invented-account'; await quoteReminder(page);
  await page.getByTestId('reminder-schedule').click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('Scheduled by Cronly');
  service.changed = true;
  await page.getByRole('button', { name: 'Check this saved reminder', exact: true }).click();
  await expect(page.getByTestId('reminder-status')).toContainText('receipt does not match');
  expect(service.posts).toBe(1);
  await quoteReminder(page);
  await page.evaluate(async id => (await import('/js/store.js')).deletePair(id), pairId);
  await page.getByTestId('reminder-schedule').click();
  await expect(page.getByTestId('reminder-status')).toContainText('verified sending route');
  expect(service.posts).toBe(1);
});

test('cross-tab stop fences a late acceptance and a stale prepared reminder cannot revive', async ({ page, context }) => {
  const service = reminderService(); let release;
  service.pause = () => new Promise(resolve => { release = resolve; });
  await setupReminders(page, context, service); await connectReminders(page); await quoteReminder(page);
  const prepared = await page.evaluate(async () => (await (await import('/js/reminder-storage.js')).listReminders())[0].id);
  await page.getByTestId('reminder-schedule').click();
  await expect.poll(() => service.posts).toBe(1);
  const other = await context.newPage(); await other.goto('/#/disclosures');
  await other.getByTestId('sharing-stop').click(); release();
  await expect(page.getByTestId('reminder-status')).toContainText('Sharing');
  expect(await page.evaluate(async () => (await (await import('/js/reminder-storage.js')).listReminders())[0].state)).toBe('unconfirmed');
  const result = await page.evaluate(async id => {
    const { sharing } = await import('/js/sharing.js'), { claimReminder } = await import('/js/reminder-storage.js');
    const revision = sharing.state().revision; sharing.allow('reminders', 'own-account', revision);
    try { await claimReminder(id, 'schedule', 'invented-account', 'p2pmfa-reminder', { revision, signal: new AbortController().signal }); return 'unexpected'; }
    catch (e) { return e.message; }
  }, prepared);
  expect(result).toContain('cannot be sent again'); expect(service.posts).toBe(1);
  await other.close();
});

test('atomic reminder claims, failed writes, stale results and clock rollback never authorize another dispatch', async ({ page, context }) => {
  const service = reminderService();
  await setupReminders(page, context, service); await connectReminders(page); await quoteReminder(page);
  // A failed pre-dispatch transaction must leave the reviewed intent unsent.
  await page.evaluate(() => {
    window.reminderPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (this.name === 'settings' && key === 'cronly-reminders-v1') throw new Error('Invented reminder write failure');
      return window.reminderPut.apply(this, arguments);
    };
  });
  await page.getByTestId('reminder-schedule').click();
  await expect(page.getByTestId('reminder-status')).toContainText('Invented reminder write failure');
  expect(service.posts).toBe(0);
  await page.evaluate(() => { IDBObjectStore.prototype.put = window.reminderPut; });
  const result = await page.evaluate(async () => {
    const m = await import('/js/reminder-storage.js'), { sharing } = await import('/js/sharing.js');
    const row = (await m.listReminders())[0], opts = { revision: sharing.state().revision, signal: new AbortController().signal };
    const claims = await Promise.allSettled([m.claimReminder(row.id, 'schedule', row.account, row.job, opts), m.claimReminder(row.id, 'schedule', row.account, row.job, opts)]);
    const first = claims.find(x => x.status === 'fulfilled').value;
    const later = await m.claimReminder(row.id, 'check', row.account, row.job, opts);
    let stale;
    try { await m.finishReminder(row.id, first.fence, { outcome: 'cancelled' }, opts); } catch (e) { stale = e.message; }
    await m.finishReminder(row.id, later.fence, { outcome: 'unknown' }, opts);
    const now = Date.now; Date.now = () => now() - 60000;
    let clock;
    try { await m.listReminders(); } catch (e) { clock = e.message; } finally { Date.now = now; }
    return { count: claims.filter(x => x.status === 'fulfilled').length, stale, clock, row: (await m.listReminders())[0] };
  });
  expect(result.count).toBe(1); expect(result.stale).toContain('newer reminder check');
  expect(result.clock).toContain('clock moved back'); expect(result.row.state).toBe('unconfirmed'); expect(service.posts).toBe(0);
});

test('saved dispatch progress survives reload, unknown checks and conflicting service receipts', async ({ page, context }) => {
  const service = reminderService();
  await setupReminders(page, context, service); await connectReminders(page); await quoteReminder(page);
  await page.getByTestId('reminder-schedule').click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('Scheduled by Cronly');
  const row = [...service.rows.values()][0];
  row.state = 'dispatching'; row.run_id = 'account:p2pmfa-reminder:once:saved_service_receipt';
  await page.getByRole('button', { name: 'Check this saved reminder', exact: true }).click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('Cronly has started dispatch');
  row.state = 'dispatched';
  await page.getByRole('button', { name: 'Check this saved reminder', exact: true }).click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('handed the run to its queue');
  // An inconclusive check must not erase the last authenticated service progress.
  await page.evaluate(async () => {
    const m = await import('/js/reminder-storage.js'), { sharing } = await import('/js/sharing.js');
    // A ledger saved before receiptState existed must keep its verified progress too.
    await m.reminderTransaction(state => { delete state.rows[0].receiptState; });
    const row = (await m.listReminders())[0], opts = { revision: sharing.state().revision, signal: new AbortController().signal };
    const claimed = await m.claimReminder(row.id, 'check', row.account, row.job, opts);
    await m.finishReminder(row.id, claimed.fence, { outcome: 'unknown', onceId: 'unverified-id', runId: 'unverified-run' }, opts);
  });
  await page.reload(); await connectReminders(page);
  row.state = 'scheduled'; delete row.run_id;
  await page.getByRole('button', { name: 'Check this saved reminder', exact: true }).click();
  await expect(page.getByTestId('reminder-status')).toContainText('does not match the saved reminder progress');
  row.state = 'dispatched'; row.run_id = 'substituted-run';
  await page.getByRole('button', { name: 'Check this saved reminder', exact: true }).click();
  await expect(page.getByTestId('reminder-status')).toContainText('does not match the saved reminder progress');
  expect(await page.evaluate(async () => (await (await import('/js/reminder-storage.js')).listReminders())[0]))
    .toMatchObject({ state: 'unconfirmed', receiptState: 'dispatched', runId: 'account:p2pmfa-reminder:once:saved_service_receipt' });
  row.run_id = 'account:p2pmfa-reminder:once:saved_service_receipt';
  await page.getByRole('button', { name: 'Check this saved reminder', exact: true }).click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('handed the run to its queue');
  expect(service.posts).toBe(1); expect(service.deletes).toBe(0);
});
