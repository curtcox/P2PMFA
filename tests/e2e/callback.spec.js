import { reloadOffline } from './helpers.js';
import { fakeDbaFrame, storedText } from './dba-frame-helper.js';
import { expect, test } from '@playwright/test';

const pairId = '03'.repeat(16), topic = '@sender/alerts';

async function providerReply(service, { method, path, body }) {
  service.requests.push({ method, path });
  let value;
  if (path === '/v1/whoami') value = { handle: service.actor };
  else if (path.startsWith('/v1/topics/')) value = { name: topic, owner: 'acct_01K00000000000000000000001',
    policy: { public_read: service.publicRead, allowed_readers: ['acct_01K00000000000000000000000'], allow_transports: ['poll'], retention_s: 600, max_cost_per_message_micros: 1000 } };
  else if (method === 'POST') {
    value = { ...body, event: 'message' }; service.messages.push(value);
    if (service.pause) await service.pause();
    if (service.drop) { service.drop = false; throw new Error('Invented lost callback reply'); }
  } else value = service.messages.map(m => JSON.stringify(m)).join('\n');
  return value;
}

async function setup(page, context) {
  const service = { requests: [], messages: [], drop: false, pause: null, publicRead: false, actor: 'sender' };
  service.frame = await fakeDbaFrame(context, 'subetha.us', request => providerReply(service, request));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(async pairId => {
    const s = await import('/js/store.js'), a = await import('/js/alert-storage.js'), o = await import('/js/alert-outbox.js');
    const p = await import('/js/core/protocol.js');
    await s.setSetting('myName', 'Pat');
    const secret = await p.importSecret(new Uint8Array(32).fill(7));
    await s.putPair({ id: pairId, name: 'Sam', role: 'a', epoch: 0, trust: 'in-person', secret });
    const handle = await a.createAlertChannel({ pairId: new Uint8Array(16).fill(3), epoch: 0, direction: 'a2b' },
      { providerBinding: { topic: '@sender/alerts', actorHandle: 'sender', purpose: 'send', readerAccountId: 'acct_01K00000000000000000000000' } });
    const created = a.alertNow(), row = await o.queueOutgoingAlert(handle, secret,
      { created, expires: created + 600, reason: 'asked-to-wait', practice: true }, { operationId: crypto.randomUUID() });
    const attempt = await o.beginOutgoingAttempt(handle, row.id), receiptId = '01K00000000000000000000000';
    await o.reconcileOutgoingAttempt(handle, row.id, attempt.attempt, { outcome: 'delivered', receiptId });
    await a.verifyAlertChannel(handle, { receiptId });
  }, pairId);
  await page.goto('/#/slow-down');
  await page.getByTestId(`slow-down-callback-${pairId}`).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ask Sam to call back');
  return service;
}

async function connect(page) {
  await page.getByTestId('callback-consent').check();
  await page.getByTestId('callback-connect-dba').click();
  await expect(page.getByTestId('callback-status')).toContainText('Connected. No callback');
}

test('slow-down callback requires separate connection and send; saved receipt survives offline reload', async ({ page, context }) => {
  const service = await setup(page, context);
  expect(service.requests).toHaveLength(0);
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  await page.getByTestId('callback-connect-dba').click();
  await expect(page.getByTestId('callback-status')).toContainText('Read and agree');
  expect(service.requests).toHaveLength(0);
  await connect(page);
  expect(service.messages).toHaveLength(0);
  await page.getByTestId('callback-send').click();
  await expect(page.getByTestId('callback-status')).toContainText('SubEtha saved the request');
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  expect(service.messages).toHaveLength(1);
  const event = await page.evaluate(async ({ pairId, message }) => {
    const pair = await (await import('/js/store.js')).getPair(pairId);
    return (await import('/js/core/circle-alert.js')).receiveCircleAlert(pair.secret,
      { pairId: new Uint8Array(16).fill(3), epoch: 0, direction: 'a2b' }, message, { claim: async () => true });
  }, { pairId, message: service.messages[0].message });
  expect(event).toMatchObject({ practice: false, reason: 'asked-to-wait' });
  await page.getByTestId('callback-check').click();
  expect(service.messages).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('callback-mobile.png'), fullPage: true });
  const count = service.requests.length;
  await page.reload();
  await expect(page.getByTestId('callback-saved')).toContainText('SubEtha saved the earlier request');
  expect(service.requests).toHaveLength(count);
  await context.setOffline(true); await reloadOffline(page, context);
  await expect(page.getByTestId('callback-receipt')).toContainText(service.messages[0].id);
  expect(service.requests).toHaveLength(count);
});

test('a lost reply is recovered by a separate read-only check after reload without another send', async ({ page, context }) => {
  const service = await setup(page, context); await connect(page); service.drop = true;
  await page.getByTestId('callback-send').click();
  await expect(page.getByTestId('callback-saved')).toContainText('may have arrived');
  expect(service.messages).toHaveLength(1);
  await page.reload(); await connect(page);
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  await page.getByTestId('callback-check').click();
  await expect(page.getByTestId('callback-receipt')).toContainText(service.messages[0].id);
  expect(service.requests.filter(r => r.method === 'POST')).toHaveLength(1);
});

test('two connected tabs publish at most one callback and a cross-tab stop suppresses late receipts', async ({ page, context }) => {
  const service = await setup(page, context); await connect(page);
  const other = await context.newPage(); await other.goto(`/#/p/${pairId}/callback`); await connect(other);
  let release; service.pause = () => new Promise(resolve => { release = resolve; });
  await Promise.all([page.getByTestId('callback-send').click(), other.getByTestId('callback-send').click()]);
  await expect.poll(() => service.messages.length).toBe(1);
  const stop = await context.newPage(); await stop.goto('/#/disclosures');
  await stop.getByTestId('sharing-stop').click(); release();
  await expect(page.getByTestId('callback-status')).toContainText('Sharing is stopped');
  await expect(other.getByTestId('callback-status')).toContainText('Sharing is stopped');
  await expect(page.getByTestId('callback-receipt')).toBeEmpty();
  await expect(other.getByTestId('callback-receipt')).toBeEmpty();
  expect(service.requests.filter(r => r.method === 'POST')).toHaveLength(1);
  await other.close(); await stop.close();
});

test('changed policy and pair changes prevent callback dispatch', async ({ page, context }) => {
  const service = await setup(page, context); service.publicRead = true;
  await page.getByTestId('callback-consent').check();
  await page.getByTestId('callback-connect-dba').click();
  await expect(page.getByTestId('callback-status')).toContainText('private, poll-only');
  expect(service.messages).toHaveLength(0);
  service.publicRead = false;
  await page.getByTestId('callback-connect-dba').click();
  await expect(page.getByTestId('callback-status')).toContainText('Connected.');
  await page.evaluate(async pairId => {
    const s = await import('/js/store.js'), pair = await s.getPair(pairId); await s.putPair({ ...pair, epoch: 1 });
  }, pairId);
  await page.getByTestId('callback-send').click();
  await expect(page.getByTestId('callback-status')).toContainText('closed');
  expect(service.messages).toHaveLength(0);
  await page.reload();
  await expect(page.getByTestId('callback-setup')).toBeVisible();
});

test('hiding the callback page aborts its session and prevents another request', async ({ page, context }) => {
  const service = await setup(page, context); await connect(page);
  const count = service.requests.length;
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.getByTestId('callback-status')).toContainText('disconnected while hidden');
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  expect(service.requests).toHaveLength(count);
});

test('navigation disconnects the signing frame and aborts pending requests before the next screen mounts', async ({ page, context }) => {
  const service = await setup(page, context); await connect(page);
  await page.evaluate(() => {
    const original = MessagePort.prototype.postMessage;
    window.frameMessages = [];
    MessagePort.prototype.postMessage = function (...args) { window.frameMessages.push(args[0]?.type); return original.apply(this, args); };
  });
  let release; service.pause = () => new Promise(resolve => { release = resolve; });
  await page.getByTestId('callback-send').click();
  await expect.poll(() => service.messages.length).toBe(1);
  // The router awaits IndexedDB before mounting. Observe the native navigation event
  // synchronously, while the old screen still exists and its network reply is pending.
  const boundary = await page.evaluate(() => new Promise(resolve => {
    window.addEventListener('hashchange', () => resolve({ disconnected: window.frameMessages.includes('disconnect'),
      requestAborted: window.frameMessages.includes('abort'), frameGone: !document.querySelector('iframe'),
      oldScreenPresent: !!document.querySelector('[data-testid="callback-send"]') }), { once: true });
    location.hash = '#/slow-down';
  }));
  release();
  expect(boundary).toEqual({ disconnected: true, requestAborted: true, frameGone: true, oldScreenPresent: true });
  await expect(page.getByTestId('slow-down-heading')).toBeVisible();
  await page.getByTestId(`slow-down-callback-${pairId}`).click();
  await expect(page.getByTestId('callback-saved')).toContainText('may have arrived');
  await expect(page.getByTestId('callback-receipt')).toBeEmpty();
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  expect(service.requests.filter(r => r.method === 'POST')).toHaveLength(1);
});

test('DBA reconnect pins the saved route and ten-cent permission caps, then sends only on a separate tap', async ({ page, context }) => {
  const service = await setup(page, context);
  await page.getByTestId('callback-consent').check();
  await page.getByTestId('callback-connect-dba').click();
  await expect(page.getByTestId('callback-status')).toContainText('Connected.');
  const [grants] = service.frame.grants;
  expect(grants.every(g => g.limits.spend_usd_per_month === 0.10)).toBe(true);
  expect(grants.some(g => g.resources?.includes(topic))).toBe(true);
  expect(service.messages).toHaveLength(0);
  await page.getByTestId('callback-send').click();
  await expect(page.getByTestId('callback-status')).toContainText('SubEtha saved the request');
  expect(service.requests.filter(r => r.method === 'POST')).toHaveLength(1);
  // The app neither calls the service itself nor keeps anything it could sign in with.
  expect(service.frame.direct).toEqual([]);
  expect(await storedText(page)).not.toMatch(/Bearer |authorization|dpop/i);
});
