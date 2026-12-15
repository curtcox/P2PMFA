import { fakeDbaFrame } from './dba-frame-helper.js';
import { expect, test } from '@playwright/test';

const pairId = '05'.repeat(16), topic = '@receiver/inbox';
const senderId = 'acct_01K00000000000000000000000', receiverId = 'acct_01K00000000000000000000001';
const vapid = Buffer.from([4, ...new Array(64).fill(1)]).toString('base64url');
const endpointId = 'ep_01K00000000000000000000000';
const quote = { delivery_usd_micros_per_message: 100, endpoint_rent_usd_micros_per_day: 50 };

function service() {
  const messages = [], requests = [], flags = {};
  let endpoint = null;
  const reply = (actor, method, path, body) => {
    requests.push({ actor, method, path, body });
    if (path === '/v1/whoami') return { handle: actor };
    if (path.startsWith('/v1/topics/')) return { name: topic, owner: receiverId, policy: { public_read: false,
      allowed_readers: [senderId], allowed_publishers: [senderId], allow_transports: ['poll', 'webpush'], retention_s: 600, max_cost_per_message_micros: 10000 } };
    if (path === '/' && method === 'POST') { const row = { ...body, event: 'message' }; messages.push(row); return row; }
    if (path.startsWith(`/${topic}/json`)) return messages.map(row => JSON.stringify(row)).join('\n');
    if (path === '/v1/config') return { vapid_public_key: vapid };
    if (path.includes('/v1/endpoints?dry_run=1')) return { dry_run: true, ...quote, ...(flags.overPrice ? { delivery_usd_micros_per_message: 10001 } : {}) };
    if (path === '/v1/endpoints' && method === 'POST') {
      endpoint = { id: endpointId, kind: 'webpush', owner_device: 'dba:device_receiver', subscriptions: [{ id: 'sub_01K00000000000000000000000', topic }], ...quote };
      if (flags.loseCreate) { flags.loseCreate = false; throw new Error('Invented lost create reply'); }
      return endpoint;
    }
    if (path === '/v1/endpoints' && method === 'GET') return { endpoints: endpoint && !flags.newDevice ? [endpoint] : [] };
    if (path === `/v1/endpoints/${endpointId}` && method === 'DELETE') { endpoint = null; if (flags.loseDelete) throw new Error('Invented lost removal reply'); return { deleted: true }; }
    throw new Error(`Unexpected mock route ${method} ${path}`);
  };
  return { messages, requests, flags, reply };
}

async function device(browser, role, actor, remote) {
  const context = await browser.newContext({ permissions: ['notifications'] });
  await context.addInitScript(() => {
    const key = Uint8Array.from([4, ...new Array(64).fill(1)]).buffer;
    let subscription = null;
    const manager = {
      async getSubscription() { return subscription; },
      async subscribe() {
        subscription = { options: { applicationServerKey: key }, async unsubscribe() { subscription = null; return true; },
          toJSON: () => ({ endpoint: 'https://push.example/opaque', keys: { p256dh: 'public-test-key', auth: 'test-auth' } }) };
        return subscription;
      },
    };
    Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', { get: () => manager });
    Notification.requestPermission = async () => 'granted';
  });
  const page = await context.newPage();
  const frame = await fakeDbaFrame(context, 'subetha.us', ({ method, path, search, body }) => remote.reply(actor, method, path + search, body));
  await page.goto('/');
  await page.evaluate(async ({ pairId, role }) => {
    const s = await import('/js/store.js'), p = await import('/js/core/protocol.js');
    await s.setSetting('myName', 'Test');
    await s.putPair({ id: pairId, name: 'Private Person', role, epoch: 0, secret: await p.importSecret(new Uint8Array(32).fill(9)) });
  }, { pairId, role });
  await page.goto(`/#/p/${pairId}/alerts`);
  await page.getByTestId('alert-purpose').selectOption(role === 'a' ? 'send' : 'receive');
  await page.getByTestId('alert-inbox-owner').check();
  await page.getByTestId('alert-actor').fill(actor); await page.getByTestId('alert-topic').fill(topic);
  await page.getByTestId('alert-reader').fill(role === 'a' ? receiverId : senderId);
  await page.getByTestId('alert-consent').check(); await page.getByTestId('alert-trusted').check();
  return { context, page, frame };
}

test('DBA keeps credentials outside the app; verified encrypted pushes wake the closed-page inbox with generic notifications and stop fences late pushes', async ({ browser }) => {
  test.skip(browser.browserType().name() !== 'chromium', 'Uses Chromium CDP to deliver a real worker push event.');
  const remote = service(), a = await device(browser, 'a', 'sender', remote), b = await device(browser, 'b', 'receiver', remote);
  try {
    expect(remote.requests).toHaveLength(0); expect([...a.frame.sent, ...b.frame.sent]).toHaveLength(0);
    await a.page.getByTestId('alert-dba-connect').click();
    await expect(a.page.getByTestId('alert-status')).toContainText('Account checked');
    await a.page.getByTestId('alert-send-practice').click();
    await expect(a.page.getByTestId('alert-sent-receipt')).toContainText('Service receipt');
    await b.page.getByTestId('alert-dba-connect').click();
    await expect(b.page.getByTestId('alert-status')).toContainText('Account checked');
    expect(b.frame.grants[0]).toEqual([{ audience: 'subetha.us',
      actions: ['subetha:subscribe', 'subetha:notify'], resources: [topic], limits: { spend_usd_per_month: 1 } }]);
    await b.page.getByTestId('alert-expected-receipt').fill(remote.messages[0].id);
    await b.page.getByTestId('alert-verify-receiver').click();
    await expect(b.page.getByTestId('alert-status')).toContainText('Practice opened');
    await b.page.getByTestId('alert-background-consent').check();
    await b.page.getByTestId('alert-background-quote').click();
    await expect(b.page.getByTestId('alert-background-status')).toContainText('dollars per alert');
    expect(remote.requests.some(r => r.path === '/v1/endpoints' && r.method === 'POST')).toBe(false);
    await b.page.getByTestId('alert-background-enable').click();
    await expect(b.page.getByTestId('alert-background-status')).toContainText('subscription confirmed');
    await a.page.getByTestId('alert-human-confirm').check(); await a.page.getByTestId('alert-confirm-sender').click();
    await a.page.getByTestId('alert-send').click(); await expect.poll(() => remote.messages.length).toBe(2);
    const message = remote.messages[1];

    let cdp = await b.context.newCDPSession(b.page); let registrations = [];
    cdp.on('ServiceWorker.workerRegistrationUpdated', event => { registrations.push(...event.registrations); });
    await cdp.send('ServiceWorker.enable');
    await expect.poll(() => registrations.find(r => r.scopeURL === 'http://localhost:8710/')?.registrationId).toBeTruthy();
    const registrationId = registrations.find(r => r.scopeURL === 'http://localhost:8710/').registrationId;
    await b.page.reload(); // No frame or credential is needed in the page to receive a push.
    const count = remote.requests.length;
    const worker = b.context.serviceWorkers().find(w => w.url().endsWith('/sw.js'));
    // Native OS notifications are unavailable in this local headless runtime. Stub only
    // the browser notification API; the actual worker push event, crypto and IDB still run.
    await worker.evaluate(() => {
      self.testNotices = [];
      self.registration.showNotification = async (title, options) => {
        const notice = { title, body: options.body, tag: options.tag, closed: false };
        notice.close = () => { notice.closed = true; }; self.testNotices.push(notice);
      };
      self.registration.getNotifications = async () => self.testNotices.filter(n => !n.closed);
    });
    const control = await b.context.newPage();
    await b.page.close();
    cdp = await b.context.newCDPSession(control); await cdp.send('ServiceWorker.enable');
    const corrupt = { ...message, message: message.message.replace('p2pmfa-circle-alert', 'wrong-alert') };
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:8710', registrationId, data: JSON.stringify(corrupt) });
    expect(await worker.evaluate(() => self.testNotices.length)).toBe(0);
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:8710', registrationId, data: JSON.stringify(message) });
    await expect.poll(() => worker.evaluate(() => self.testNotices.filter(n => !n.closed).map(n => n.title))).toEqual(['Open P2PMFA']);
    const notices = await worker.evaluate(() => self.testNotices.filter(n => !n.closed).map(n => ({ title: n.title, body: n.body })));
    expect(JSON.stringify(notices)).not.toContain('Private Person');
    expect(remote.requests).toHaveLength(count);
    b.page = await b.context.newPage(); await b.page.goto(`/#/p/${pairId}/alerts`);
    await b.page.getByTestId('alert-stop').click();
    // Live callbacks now reuse one intent. A fresh practice gives this stop check a
    // valid, unseen message, so replay rejection cannot make the assertion pass.
    await a.page.getByTestId('alert-send-practice').click(); await expect.poll(() => remote.messages.length).toBe(3);
    expect(remote.messages[2].id).not.toBe(message.id);
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:8710', registrationId, data: JSON.stringify(remote.messages[2]) });
    await expect.poll(() => worker.evaluate(() => self.testNotices.filter(n => !n.closed).length)).toBe(0);
    await b.page.getByRole('button', { name: `Use saved receiving route ${topic}` }).click();
    await b.page.getByTestId('alert-read-saved').click();
    await expect(b.page.getByTestId('alert-messages')).toContainText('Private Person asks you to call back');
    for (const d of [a, b]) expect(d.frame.direct).toEqual([]);
  } finally { await a.context.close(); await b.context.close(); }
});


test('background quotes enforce the cap and lost registration/removal replies preserve uncertainty', async ({ browser }) => {
  test.skip(browser.browserType().name() !== 'chromium', 'This browser fixture uses Chromium notification permissions; real WebKit device checks remain.');
  const remote = service(), a = await device(browser, 'a', 'sender', remote), b = await device(browser, 'b', 'receiver', remote);
  try {
    await a.page.getByTestId('alert-dba-connect').click();
    await expect(a.page.getByTestId('alert-status')).toContainText('Account checked');
    await a.page.getByTestId('alert-send-practice').click(); await expect.poll(() => remote.messages.length).toBe(1);
    await b.page.getByTestId('alert-dba-connect').click(); await expect(b.page.getByTestId('alert-status')).toContainText('Account checked');
    await b.page.getByTestId('alert-expected-receipt').fill(remote.messages[0].id);
    await b.page.getByTestId('alert-verify-receiver').click(); await expect(b.page.getByTestId('alert-status')).toContainText('Practice opened');
    await b.page.getByTestId('alert-background-consent').check();
    remote.flags.overPrice = true;
    await b.page.getByTestId('alert-background-quote').click(); await expect(b.page.getByTestId('alert-error')).toContainText('exceeds one cent');
    expect(remote.requests.some(r => r.path === '/v1/endpoints' && r.method === 'POST')).toBe(false);
    remote.flags.overPrice = false;
    await b.page.getByTestId('alert-background-quote').click(); await expect(b.page.getByTestId('alert-background-status')).toContainText('dollars per alert');
    remote.flags.loseCreate = true;
    await b.page.getByTestId('alert-background-enable').click(); await expect(b.page.getByTestId('alert-error')).not.toBeEmpty();
    let records = await b.page.evaluate(async () => (await import('/js/push-inbox.js')).pushTransaction(s => [...s.tables.alertPush.values()]));
    expect(records.find(row => row.id !== 'state')).toMatchObject({ enabled: false, status: 'unconfirmed' });
    expect(remote.requests.filter(r => r.path === '/v1/endpoints' && r.method === 'POST')).toHaveLength(1);
    // A second explicit click reuses this browser address; there is no automatic retry.
    await b.page.getByTestId('alert-background-enable').click(); await expect(b.page.getByTestId('alert-background-status')).toContainText('subscription confirmed');
    remote.flags.newDevice = true;
    await b.page.getByTestId('alert-dba-connect').click();
    await expect(b.page.getByTestId('alert-status')).toContainText('Some saved background registrations need setup again');
    records = await b.page.evaluate(async () => (await import('/js/push-inbox.js')).pushTransaction(s => [...s.tables.alertPush.values()]));
    expect(records.find(row => row.id !== 'state')).toMatchObject({ enabled: false, status: 'needs-review' });
    remote.flags.newDevice = false;
    await b.page.getByTestId('alert-background-quote').click(); await expect(b.page.getByTestId('alert-background-status')).toContainText('dollars per alert');
    await b.page.getByTestId('alert-background-enable').click(); await expect(b.page.getByTestId('alert-background-status')).toContainText('subscription confirmed');
    remote.flags.loseDelete = true;
    await b.page.getByTestId('alert-background-remove').click(); await expect(b.page.getByTestId('alert-error')).toContainText('Service removal is not confirmed');
    records = await b.page.evaluate(async () => (await import('/js/push-inbox.js')).pushTransaction(s => [...s.tables.alertPush.values()]));
    expect(records.every(row => row.enabled === false)).toBe(true);
  } finally { await a.context.close(); await b.context.close(); }
});
