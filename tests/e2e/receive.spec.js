import { expect, test } from '@playwright/test';
import { receiveFixture, connectReceive } from './receive-helpers.js';
import { pairId } from './saved-alert-helpers.js';

test('receive page separates consent, connect and one-time reads; saved alerts still need an explicit Open', async ({ page, context }) => {
  const { service, message } = await receiveFixture(page, context);
  expect(service.requests).toEqual([]);
  await expect(page.getByTestId('receive-check')).toBeDisabled();
  await page.getByTestId('receive-connect-dba').click();
  await expect(page.getByTestId('receive-status')).toContainText('Read and agree');
  expect(service.requests).toEqual([]);
  await connectReceive(page);
  expect(service.requests.some(r => r.path.endsWith('/json'))).toBe(false);
  await page.getByTestId('receive-check').click();
  await expect(page.getByTestId('receive-status')).toContainText('One new alert was saved');
  await expect(page.getByText('Sam asks you to call back', { exact: false })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('receive-mobile.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByTestId('receive-check').click();
  await expect(page.getByTestId('receive-status')).toContainText('No new alert was confirmed');
  const id = await page.evaluate(async message => {
    const a = await import('/js/alert-storage.js');
    return a.alertTransaction(state => [...state.tables.alertInbox.values()].find(row => row.envelope === message.message).id);
  }, message);
  await page.getByTestId('receive-inbox').click();
  await expect(page.getByTestId('inbox-count')).toContainText('3 unread');
  await page.getByTestId(`inbox-open-${id}`).click();
  await expect(page.getByTestId('inbox-items')).toContainText('Sam asks you to call back');
  expect(service.requests.every(r => r.method === 'GET')).toBe(true);
});

test('failed reads remain explicit and never retry or erase the existing local inbox', async ({ page, context }) => {
  const { service } = await receiveFixture(page, context); await connectReceive(page); service.fail = true;
  await page.getByTestId('receive-check').click();
  await expect(page.getByTestId('receive-status')).toContainText('Some alerts may already be saved');
  expect(service.requests.filter(r => r.path.endsWith('/json'))).toHaveLength(1);
  expect(await page.evaluate(async () => (await (await import('/js/saved-alerts.js')).listSavedAlerts()).length)).toBe(2);
  service.fail = false;
  await page.getByTestId('receive-check').click();
  await expect(page.getByTestId('receive-status')).toContainText('One new alert was saved');
  expect(service.requests.filter(r => r.path.endsWith('/json'))).toHaveLength(2);
  const count = service.requests.length;
  await page.reload();
  await expect(page.getByTestId('receive-status')).toContainText('Off.');
  expect(service.requests).toHaveLength(count);
});

for (const interruption of ['navigation', 'hide', 'cross-tab stop']) test(`${interruption} during decryption prevents a late inbox commit`, async ({ page, context }) => {
  const { f } = await receiveFixture(page, context); await connectReceive(page);
  await page.evaluate(() => {
    window.receiveDecrypt = crypto.subtle.decrypt.bind(crypto.subtle);
    crypto.subtle.decrypt = async (...args) => {
      const value = await window.receiveDecrypt(...args); window.receiveDecryptStarted = true;
      await new Promise(resolve => { window.releaseReceiveDecrypt = resolve; }); return value;
    };
  });
  await page.getByTestId('receive-check').click();
  await expect.poll(() => page.evaluate(() => window.receiveDecryptStarted)).toBe(true);
  let other;
  if (interruption === 'navigation') await page.getByTestId('receive-inbox').click();
  if (interruption === 'hide') await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  if (interruption === 'cross-tab stop') {
    other = await context.newPage(); await other.goto('/#/disclosures'); await other.getByTestId('sharing-stop').click();
  }
  await page.evaluate(() => { window.releaseReceiveDecrypt(); crypto.subtle.decrypt = window.receiveDecrypt; });
  if (interruption === 'navigation') await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saved alerts from Sam');
  else await expect(page.getByTestId('receive-status')).toContainText(interruption === 'hide' ? 'disconnected while hidden' : 'Sharing is stopped');
  expect(await page.evaluate(async f => (await (await import('/js/alert-inbox.js')).listAlertInbox(f.handle)).length, f)).toBe(2);
  await other?.close();
});

test('account and key changes block later reads; an unverified route offers only quiet-day setup', async ({ page, context }) => {
  const { f, service } = await receiveFixture(page, context); await connectReceive(page); service.actor = 'other';
  await page.getByTestId('receive-check').click();
  await expect(page.getByTestId('receive-status')).toContainText('account changed');
  expect(service.requests.some(r => r.path.endsWith('/json'))).toBe(false);
  service.actor = 'reader';
  await page.evaluate(async f => {
    const s = await import('/js/store.js'); await s.putPair({ ...(await s.getPair(f.pairId)), epoch: 1 });
  }, f);
  const count = service.requests.length;
  await page.getByTestId('receive-check').click();
  await expect(page.getByTestId('receive-status')).toContainText('closed');
  expect(service.requests).toHaveLength(count);
  await page.reload(); await expect(page.getByTestId('receive-setup')).toBeVisible();
});

test('receiver-owned DBA connection requests subscribe only on the saved topic and never enables push', async ({ page, context }) => {
  const { service, topic } = await receiveFixture(page, context, { receiverOwned: true });
  service.approve = grants => grants.map(g => ({ ...g, resources: ['@reader/another'] }));
  await page.getByTestId('receive-consent').check(); await page.getByTestId('receive-connect-dba').click();
  await expect(page.getByTestId('receive-status')).toContainText('DBA connection was not confirmed');
  expect(service.requests).toEqual([]);
  await expect(page.getByTestId('receive-check')).toBeDisabled();
  // A wider approval the person already gave this app covers the route.
  service.approve = grants => grants.map(g => ({ ...g, actions: [...g.actions, 'subetha:notify'], limits: { spend_usd_per_month: 1 } }));
  await page.getByTestId('receive-connect-dba').click();
  await expect(page.getByTestId('receive-status')).toContainText('Connected. No inbox read');
  expect(service.frame.grants.at(-1)).toEqual([{ audience: 'subetha.us', actions: ['subetha:subscribe'], resources: [topic], limits: { spend_usd_per_month: 0.10 } }]);
  expect(service.requests.some(r => r.path.endsWith('/json'))).toBe(false);
  await page.getByTestId('receive-check').click();
  await expect(page.getByTestId('receive-status')).toContainText('One new alert was saved');
  expect(service.requests.every(r => r.method === 'GET')).toBe(true);
  expect(service.requests.some(r => r.path.includes('/endpoints'))).toBe(false);
  expect(service.frame.direct).toEqual([]);
  await page.getByTestId('receive-inbox').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saved alerts from Sam');
  expect(await page.evaluate(async pairId => (await (await import('/js/saved-alerts.js')).listSavedAlerts(pairId)).length, pairId)).toBe(2);
});

test('one approval covers every verified route on this account; routes on other accounts and unpractised ones are left out', async ({ page, context }) => {
  const { f, service } = await receiveFixture(page, context);
  await page.evaluate(async ({ receipt }) => {
    const a = await import('/js/alert-storage.js'), o = await import('/js/alert-outbox.js'), d = await import('/js/alert-dispatch.js');
    const pair = await (await import('/js/store.js')).getPair('03'.repeat(16));
    const add = async (topic, actorHandle, verify) => {
      const providerBinding = { topic, actorHandle, purpose: 'send', readerAccountId: 'acct_01K00000000000000000000001' };
      const handle = await a.createAlertChannel({ pairId: new Uint8Array(16).fill(3), epoch: 0, direction: 'b2a' }, { providerBinding });
      if (!verify) return;
      const created = a.alertNow();
      const row = await o.queueOutgoingAlert(handle, pair.secret, { created, expires: created + 600, reason: 'asked-to-wait', practice: true }, { operationId: crypto.randomUUID() });
      const { providerBinding: binding } = await a.readAlertChannel(handle);
      await d.dispatchOutgoingAlert(handle, row.id, { binding, publish: async () => ({ outcome: 'delivered', receiptId: receipt }) }, { signal: AbortSignal.timeout(5000) });
      await a.verifyAlertChannel(handle, { receiptId: receipt });
    };
    await add('@reader/to_sam', 'reader', true); await add('@other/to_sam', 'other', true); await add('@reader/unpractised', 'reader', false);
  }, { receipt: '01K00000000000000000000009' });
  const limits = { spend_usd_per_month: 0.10 };
  const expected = [{ audience: 'subetha.us', actions: ['subetha:subscribe'], resources: ['@sender/alerts'], limits },
    { audience: 'subetha.us', actions: ['subetha:publish', 'subetha:subscribe'], resources: ['@reader/to_sam'], limits }];
  // Taking another route out while approving still leaves this page working.
  service.approve = grants => grants.filter(g => g.resources.includes('@sender/alerts'));
  await page.reload(); await connectReceive(page);
  expect(service.frame.grants.at(-1)).toEqual(expected);
  await page.goto(`/#/p/${f.pairId}/callback`);
  await page.getByTestId('callback-route').selectOption({ label: '@reader/to_sam' });
  await page.getByTestId('callback-consent').check(); await page.getByTestId('callback-connect-dba').click();
  await expect(page.getByTestId('callback-status')).toContainText('DBA connection was not confirmed');
  expect(service.frame.grants.at(-1)).toEqual(expected);
});
