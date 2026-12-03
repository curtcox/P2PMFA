import { expect, test } from '@playwright/test';

const pairId = '03'.repeat(16);
const topic = '@sender/alerts';
const readerId = 'acct_01K00000000000000000000000';
const senderId = 'acct_01K00000000000000000000001';
const token = handle => `se_${handle}_${'x'.repeat(40)}`;

async function device(browser, role, handle, service, raw = 7) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('https://subetha.us/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const auth = request.headers().authorization;
    service.requests.push({ method: request.method(), path: url.pathname, auth });
    let value, contentType = 'application/json', status = 200;
    if (url.pathname === '/v1/whoami') value = { handle: auth === `Bearer ${token(handle)}` ? handle : 'wrong-account' };
    else if (url.pathname.startsWith('/v1/topics/')) value = { name: topic, owner: senderId, policy: service.policy };
    else if (request.method() === 'POST') {
      const body = request.postDataJSON();
      value = { ...body, event: 'message' };
      service.messages.push(value);
      if (service.pause) await service.pause();
    } else if (url.pathname === `/${topic}/json`) { value = service.messages.map(x => JSON.stringify(x)).join('\n'); contentType = 'application/x-ndjson'; }
    else { status = 404; value = {}; }
    await route.fulfill({ status, contentType, headers: { 'Access-Control-Allow-Origin': '*' },
      body: typeof value === 'string' ? value : JSON.stringify(value) }).catch(() => {});
  });
  const page = await context.newPage();
  await page.goto('/');
  await page.evaluate(async ({ pairId, role, raw }) => {
    const s = await import('/js/store.js'), p = await import('/js/core/protocol.js');
    await s.setSetting('myName', 'Test');
    await s.putPair({ id: pairId, name: 'Sam', role, epoch: 0, trust: 'in-person', secret: await p.importSecret(new Uint8Array(32).fill(raw)) });
  }, { pairId, role, raw });
  await page.goto(`/#/p/${pairId}/alerts`);
  await expect(page.getByRole('heading', { name: 'Online alerts with Sam' })).toBeVisible();
  return { context, page };
}

async function connect(page, purpose, handle) {
  await page.getByTestId('alert-purpose').selectOption(purpose);
  await page.getByTestId('alert-actor').fill(handle);
  await page.getByTestId('alert-topic').fill(topic);
  if (purpose === 'send') await page.getByTestId('alert-reader').fill(readerId);
  await page.getByTestId('alert-token').fill(token(handle));
  await page.getByTestId('alert-consent').check();
  await page.getByTestId('alert-trusted').check();
  await page.getByTestId('alert-connect').click();
  await expect(page.getByTestId('alert-status')).toContainText('Account checked');
  await expect(page.getByTestId('alert-token')).toHaveValue('');
}

function serviceFixture() {
  return { messages: [], requests: [], policy: { public_read: false, allowed_readers: [readerId],
    allow_transports: ['poll'], retention_s: 600, max_cost_per_message_micros: 1000 } };
}

test('explicit setup binds a practice to its pair and route; reconnect needs a token and saved inbox opens offline after stop', async ({ browser }) => {
  const service = serviceFixture();
  const a = await device(browser, 'a', 'sender', service), b = await device(browser, 'b', 'reader', service);
  try {
    expect(service.requests).toHaveLength(0);
    expect(await a.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await a.page.screenshot({ path: test.info().outputPath('online-alert-setup.png'), fullPage: true });
    await a.page.getByTestId('alert-connect').click();
    await expect(a.page.getByTestId('alert-error')).toContainText('Read the sharing details');
    expect(service.requests).toHaveLength(0);
    await connect(a.page, 'send', 'sender');
    await a.page.getByTestId('alert-send').click();
    await expect(a.page.getByTestId('alert-error')).toContainText('Finish the practice');
    expect(service.messages).toHaveLength(0);
    await a.page.getByTestId('alert-send-practice').click();
    await expect(a.page.getByTestId('alert-sent-receipt')).toContainText('Service receipt:');
    const receipt = service.messages[0].id;
    await connect(b.page, 'receive', 'reader');
    await b.page.getByTestId('alert-expected-receipt').fill(receipt);
    await b.page.getByTestId('alert-verify-receiver').click();
    await expect(b.page.getByTestId('alert-status')).toContainText('Practice opened');
    await a.page.getByTestId('alert-human-confirm').check();
    await a.page.getByTestId('alert-confirm-sender').click();
    await expect(a.page.getByTestId('alert-status')).toContainText('Practice confirmed together');
    await a.page.getByTestId('alert-send').click();
    await expect.poll(() => service.messages.length).toBe(2);
    await b.page.getByTestId('alert-poll').click();
    await expect(b.page.getByTestId('alert-messages')).toContainText('Sam asks you to call back');
    const count = service.requests.length;
    await b.page.reload();
    await expect(b.page.getByTestId('alert-status')).toContainText('Off.');
    expect(service.requests).toHaveLength(count);
    await expect(b.page.getByTestId('alert-poll')).toBeHidden();
    await b.page.getByRole('button', { name: `Use saved receiving route ${topic}` }).click();
    await b.page.getByTestId('alert-stop').click();
    await b.context.setOffline(true);
    await b.page.getByTestId('alert-read-saved').click();
    await expect(b.page.getByTestId('alert-messages')).toContainText('Sam asks you to call back');
    expect(service.requests).toHaveLength(count);
    const storage = await a.page.evaluate(async () => {
      const db = await (await import('/js/store.js')).openDatabase();
      return new Promise(resolve => {
        const tx = db.transaction([...db.objectStoreNames]); const all = [];
        for (const name of db.objectStoreNames) { const req = tx.objectStore(name).getAll(); req.onsuccess = () => all.push(...req.result); }
        tx.oncomplete = () => resolve(JSON.stringify(all));
      });
    });
    expect(storage).not.toContain(token('sender'));
    expect(storage).not.toContain('Bearer');
    expect(service.requests.every(r => r.auth?.startsWith('Bearer se_'))).toBe(true);
  } finally { await a.context.close(); await b.context.close(); }
});

test('public topics, wrong keys, reflected direction and substituted adapters never verify a subscription', async ({ browser }) => {
  const service = serviceFixture();
  const a = await device(browser, 'a', 'sender', service);
  try {
    service.policy.public_read = true;
    await a.page.getByTestId('alert-purpose').selectOption('send');
    await a.page.getByTestId('alert-actor').fill('sender');
    await a.page.getByTestId('alert-topic').fill(topic);
    await a.page.getByTestId('alert-reader').fill(readerId);
    await a.page.getByTestId('alert-token').fill(token('sender'));
    await a.page.getByTestId('alert-consent').check(); await a.page.getByTestId('alert-trusted').check();
    await a.page.getByTestId('alert-connect').click();
    await expect(a.page.getByTestId('alert-error')).toContainText('private, poll-only');
    expect(service.messages).toHaveLength(0);
    service.policy.public_read = false;
    await connect(a.page, 'send', 'sender');
    await a.page.getByTestId('alert-send-practice').click();
    await expect.poll(() => service.messages.length).toBe(1);
    for (const [role, raw] of [['b', 8], ['a', 7]]) {
      const wrong = await device(browser, role, 'reader', service, raw);
      try {
        await connect(wrong.page, 'receive', 'reader');
        await wrong.page.getByTestId('alert-expected-receipt').fill(service.messages[0].id);
        await wrong.page.getByTestId('alert-verify-receiver').click();
        await expect(wrong.page.getByTestId('alert-error')).not.toBeEmpty();
        const channels = await wrong.page.evaluate(async pairId => (await import('/js/alert-storage.js')).listProviderAlertChannels(pairId), pairId);
        expect(channels.every(channel => channel.verified === false)).toBe(true);
      } finally { await wrong.context.close(); }
    }
    const result = await a.page.evaluate(async pairId => {
      const storage = await import('/js/alert-storage.js'), dispatch = await import('/js/alert-dispatch.js');
      const [channel] = await storage.listProviderAlertChannels(pairId);
      let polls = 0;
      try { await dispatch.receiveIncomingAlerts(channel, null, { binding: { ...channel.providerBinding, topic: '@other/topic' }, poll: async () => { polls++; return []; } }, { signal: new AbortController().signal }); }
      catch (e) { return { error: e.message, polls }; }
    }, pairId);
    expect(result).toEqual({ error: 'The provider does not match this saved alert route.', polls: 0 });
  } finally { await a.context.close(); }
});
