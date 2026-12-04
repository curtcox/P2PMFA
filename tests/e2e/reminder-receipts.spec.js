import { routeProvider } from './provider-route.js';
import { expect, test } from '@playwright/test';
import { setupReminders, reminderService, connectReminders, quoteReminder, pairId } from './reminder-helpers.js';

async function prepared(page, context) {
  const service = reminderService();
  await setupReminders(page, context, service); await connectReminders(page); await quoteReminder(page);
  await page.getByTestId('reminder-schedule').click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('Scheduled by Cronly');
  const row = await page.evaluate(async () => (await (await import('/js/reminder-storage.js')).listReminders())[0]);
  return { service, row };
}

async function subetha(page, context, row, connectAutomatically = true) {
  const service = { requests: [], messages: [], pause: null };
  await routeProvider(context, 'https://subetha.us/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    service.requests.push({ method: req.method(), path });
    let value, contentType = 'application/json';
    if (path === '/v1/whoami') value = { handle: 'sender' };
    else if (path.startsWith('/v1/topics/')) value = { name: '@sender/alerts', owner: 'acct_01K00000000000000000000001',
      policy: { public_read: false, allowed_readers: ['acct_01K00000000000000000000000'], allow_transports: ['poll'], retention_s: 600, max_cost_per_message_micros: 1000 } };
    else {
      if (service.pause) await service.pause();
      contentType = 'application/x-ndjson'; value = service.messages.map(m => JSON.stringify(m)).join('\n');
    }
    await route.fulfill({ status: 200, contentType, body: typeof value === 'string' ? value : JSON.stringify(value) }).catch(() => {});
  });
  await page.goto(`/#/p/${pairId}/alerts`);
  if (connectAutomatically) await page.evaluate(async handle => {
    const { readAlertChannel } = await import('/js/alert-storage.js'), { sharing } = await import('/js/sharing.js');
    const channel = await readAlertChannel(handle);
    await (await import('/js/online-alerts.js')).connectAlertProvider(channel.pairId, channel.providerBinding, `se_${'x'.repeat(40)}`,
      { handle, revision: sharing.state().revision, signal: new AbortController().signal });
  }, row.handle);
  return service;
}

const check = (page, row) => page.evaluate(async row => {
  const { sharing } = await import('/js/sharing.js');
  try {
    return await (await import('/js/reminder-receipts.js')).checkReminderReceipt(row.id, row.handle,
      { revision: sharing.state().revision, signal: new AbortController().signal });
  } catch (error) { return { error: error.message, name: error.name }; }
}, row);

test('read-only receipt checks preserve exact storage proof across missing reads and offline reload', async ({ page, context }) => {
  const { service: cronly, row } = await prepared(page, context), service = await subetha(page, context, row);
  const absent = await check(page, row);
  expect(absent).toMatchObject({ state: 'scheduled', storageCheckState: 'unconfirmed' });
  const message = { ...JSON.parse(row.input.subetha_message), event: 'message' };
  service.messages = [{ ...message, message: 'changed encrypted bytes' }];
  expect((await check(page, row)).error).toContain('does not match');
  service.messages = [message];
  expect(await check(page, row)).toMatchObject({ state: 'scheduled', storageCheckState: 'stored', storageReceiptId: message.id });
  service.messages = [];
  expect(await check(page, row)).toMatchObject({ storageCheckState: 'unconfirmed', storageReceiptId: message.id });
  const count = service.requests.length;
  await page.reload();
  await context.setOffline(true);
  expect(await page.evaluate(async () => (await (await import('/js/reminder-storage.js')).listReminders())[0]))
    .toMatchObject({ storageReceiptId: message.id, state: 'scheduled' });
  expect(service.requests).toHaveLength(count);
  expect(service.requests.every(r => r.method === 'GET')).toBe(true);
  expect(cronly.posts).toBe(1); expect(cronly.deletes).toBe(0);
});

test('receipt claims reject stale results, failed writes, changed routes and pair deletion', async ({ page, context }) => {
  const { row } = await prepared(page, context);
  const result = await page.evaluate(async row => {
    const m = await import('/js/reminder-storage.js'), { sharing } = await import('/js/sharing.js');
    const opts = { revision: sharing.state().revision, signal: new AbortController().signal };
    const errors = {};
    const attempt = async (name, work) => { try { await work(); } catch (e) { errors[name] = e.message; } };
    await attempt('unclaimed', () => m.finishReminderReceipt(row.id, undefined, { outcome: 'unknown' }, opts));
    await attempt('route', () => m.claimReminderReceipt(row.id, { ...row.handle, generation: 'other' }, opts));
    const first = await m.claimReminderReceipt(row.id, row.handle, opts), later = await m.claimReminderReceipt(row.id, row.handle, opts);
    const receipt = { outcome: 'delivered', receiptId: JSON.parse(row.input.subetha_message).id };
    await attempt('stale', () => m.finishReminderReceipt(row.id, first.storageFence, receipt, opts));
    await attempt('substituted', () => m.finishReminderReceipt(row.id, later.storageFence, { ...receipt, receiptId: '01K00000000000000000000000' }, opts));
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (this.name === 'settings' && key === 'cronly-reminders-v1') throw new Error('Invented receipt write failure');
      return put.apply(this, arguments);
    };
    await attempt('write', () => m.finishReminderReceipt(row.id, later.storageFence, receipt, opts));
    IDBObjectStore.prototype.put = put;
    const before = (await m.listReminders())[0];
    await (await import('/js/store.js')).deletePair(row.pairId);
    await attempt('deleted', () => m.finishReminderReceipt(row.id, later.storageFence, receipt, opts));
    return { errors, before, after: (await m.listReminders())[0] };
  }, row);
  expect(result.errors.route).toContain('verified sending route');
  expect(result.errors.unclaimed).toContain('newer storage check');
  expect(result.errors.stale).toContain('newer storage check');
  expect(result.errors.substituted).toContain('does not match');
  expect(result.errors.write).toContain('Invented receipt write failure');
  expect(result.errors.deleted).toContain('verified sending route');
  expect(result.before.storageReceiptId).toBeUndefined(); expect(result.after.storageReceiptId).toBeUndefined();
});

for (const interruption of ['cross-tab stop', 'session disconnect']) test(`${interruption} suppresses late storage receipts without another send`, async ({ page, context }) => {
  const { service: cronly, row } = await prepared(page, context), service = await subetha(page, context, row);
  service.messages = [{ ...JSON.parse(row.input.subetha_message), event: 'message' }];
  let release;
  service.pause = () => new Promise(resolve => { release = resolve; });
  const pending = check(page, row);
  await expect.poll(() => service.requests.some(r => r.path.endsWith('/json'))).toBe(true);
  let other;
  if (interruption === 'cross-tab stop') {
    other = await context.newPage(); await other.goto('/#/disclosures');
    await other.getByTestId('sharing-stop').click();
  } else await page.evaluate(async handle => (await import('/js/online-alerts.js')).disconnectAlertProvider(handle), row.handle);
  release();
  expect((await pending).name).toBe('AbortError');
  expect(await page.evaluate(async () => (await (await import('/js/reminder-storage.js')).listReminders())[0]))
    .toMatchObject({ storageCheckState: 'unconfirmed', state: 'scheduled' });
  expect(cronly.posts).toBe(1); expect(cronly.deletes).toBe(0);
  await other?.close();
});

test('separate consent and a connected saved route expose storage proof in both screens offline', async ({ page, context }) => {
  const { service: cronly, row } = await prepared(page, context), service = await subetha(page, context, row, false);
  await page.locator('a[href="#/"]').first().click();
  await page.getByTestId('reminders-go').click();
  await page.getByTestId(`reminder-receipt-route-${row.id}`).click();
  await expect(page.getByRole('heading', { name: 'Check a scheduled practice' })).toBeVisible();
  expect(service.requests).toHaveLength(0);
  const checkButton = () => page.getByTestId(`reminder-receipt-check-${row.id}`);
  await checkButton().click();
  await expect(page.getByTestId('reminder-receipt-status')).toContainText('Read and agree');
  expect(service.requests).toHaveLength(0);
  await page.getByTestId('reminder-receipt-consent').check();
  await checkButton().click();
  await expect(page.getByTestId('reminder-receipt-status')).toContainText('Connect this reminder');
  expect(service.requests).toHaveLength(0);
  await page.getByRole('button', { name: 'Use saved sending route @sender/alerts', exact: true }).click();
  await page.getByTestId('alert-token').fill(`se_${'x'.repeat(40)}`);
  await page.getByTestId('alert-consent').check(); await page.getByTestId('alert-trusted').check();
  await page.getByTestId('alert-connect').click();
  await expect(page.getByTestId('alert-status')).toContainText('Practice was verified');
  service.messages = [{ ...JSON.parse(row.input.subetha_message), event: 'message' }];
  await checkButton().click();
  await expect(page.getByTestId('reminder-receipt-status')).toContainText('SubEtha storage was confirmed');
  await expect(page.getByTestId('reminder-receipt-ledger')).toContainText('does not prove your person opened it');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByTestId('reminder-receipt-ledger').screenshot({ path: test.info().outputPath('reminder-storage-mobile.png') });
  const count = service.requests.length;
  await page.reload();
  await expect(page.getByTestId('reminder-receipt-ledger')).toContainText('SubEtha receipt:');
  expect(service.requests).toHaveLength(count);
  await context.setOffline(true);
  await page.locator('a[href="#/"]').first().click();
  await page.getByTestId('reminders-go').click();
  await expect(page.getByTestId('reminder-ledger')).toContainText('SubEtha storage was confirmed');
  await expect(page.getByTestId('reminder-ledger')).toContainText('Scheduled by Cronly');
  expect(service.requests).toHaveLength(count);
  expect(service.requests.every(r => r.method === 'GET')).toBe(true);
  expect(cronly.posts).toBe(1); expect(cronly.deletes).toBe(0);
});
