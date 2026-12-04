import { reloadOffline } from './helpers.js';
import { routeProvider } from './provider-route.js';
import { expect, test } from '@playwright/test';

const pairId = '03'.repeat(16), topic = '@sender/alerts';
const token = `se_${'x'.repeat(40)}`;

async function providerReply(service, { method, path, body }) {
  service.requests.push({ method, path });
  let value, contentType = 'application/json';
  if (path === '/v1/whoami') value = { handle: service.actor };
  else if (path.startsWith('/v1/topics/')) value = { name: topic, owner: 'acct_01K00000000000000000000001',
    policy: { public_read: service.publicRead, allowed_readers: ['acct_01K00000000000000000000000'], allow_transports: ['poll'], retention_s: 600, max_cost_per_message_micros: 1000 } };
  else if (method === 'POST') {
    value = { ...body, event: 'message' }; service.messages.push(value);
    if (service.pause) await service.pause();
    if (service.drop) { service.drop = false; throw new Error('Invented lost callback reply'); }
  } else { contentType = 'application/x-ndjson'; value = service.messages.map(m => JSON.stringify(m)).join('\n'); }
  return { contentType, body: typeof value === 'string' ? value : JSON.stringify(value) };
}

async function setup(page, context) {
  const service = { requests: [], messages: [], drop: false, pause: null, publicRead: false, actor: 'sender' };
  await routeProvider(context, 'https://subetha.us/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    let response;
    try { response = await providerReply(service, { method: req.method(), path, body: req.method() === 'POST' ? req.postDataJSON() : undefined }); }
    catch { await route.abort('failed').catch(() => {}); return; }
    await route.fulfill({ status: 200, ...response }).catch(() => {});
  });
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
  await page.getByText('Use a short-lived SubEtha token instead', { exact: true }).click();
  await page.getByTestId('callback-token').fill(token);
  await page.getByTestId('callback-connect-token').click();
  await expect(page.getByTestId('callback-status')).toContainText('Connected. No callback');
  await expect(page.getByTestId('callback-token')).toHaveValue('');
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
  await expect(page.getByTestId('callback-token')).toHaveValue('');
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
  await page.getByText('Use a short-lived SubEtha token instead', { exact: true }).click();
  await page.getByTestId('callback-token').fill(token); await page.getByTestId('callback-connect-token').click();
  await expect(page.getByTestId('callback-status')).toContainText('private, poll-only');
  expect(service.messages).toHaveLength(0);
  service.publicRead = false;
  await page.getByTestId('callback-token').fill(token); await page.getByTestId('callback-connect-token').click();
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

test('hiding the callback page clears its token, aborts its session and prevents another request', async ({ page, context }) => {
  const service = await setup(page, context); await connect(page);
  await page.getByTestId('callback-token').fill(token);
  const count = service.requests.length;
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.getByTestId('callback-status')).toContainText('disconnected while hidden');
  await expect(page.getByTestId('callback-token')).toHaveValue('');
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  expect(service.requests).toHaveLength(count);
});

test('navigation clears callback credentials and aborts pending requests before the next screen mounts', async ({ page, context }) => {
  const service = await setup(page, context); await connect(page);
  await page.getByTestId('callback-token').fill(token);
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = (url, options) => {
      if (options?.method === 'POST') window.callbackSignal = options.signal;
      return original(url, options);
    };
  });
  let release; service.pause = () => new Promise(resolve => { release = resolve; });
  await page.getByTestId('callback-send').click();
  await expect.poll(() => service.messages.length).toBe(1);
  // The router awaits IndexedDB before mounting. Observe the native navigation event
  // synchronously, while the old screen still exists and its network reply is pending.
  const boundary = await page.evaluate(() => new Promise(resolve => {
    const field = document.querySelector('[data-testid="callback-token"]');
    window.addEventListener('hashchange', () => resolve({ tokenCleared: field.value === '',
      requestAborted: window.callbackSignal.aborted,
      oldScreenPresent: !!document.querySelector('[data-testid="callback-send"]') }), { once: true });
    location.hash = '#/slow-down';
  }));
  release();
  expect(boundary).toEqual({ tokenCleared: true, requestAborted: true, oldScreenPresent: true });
  await expect(page.getByTestId('slow-down-heading')).toBeVisible();
  await page.getByTestId(`slow-down-callback-${pairId}`).click();
  await expect(page.getByTestId('callback-saved')).toContainText('may have arrived');
  await expect(page.getByTestId('callback-receipt')).toBeEmpty();
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  expect(service.requests.filter(r => r.method === 'POST')).toHaveLength(1);
});

test('DBA reconnect pins the saved route and ten-cent permission caps, then sends only on a separate tap', async ({ page, context }) => {
  const service = await setup(page, context);
  let grants;
  await page.exposeFunction('callbackDba', async m => {
    if (m.type === 'connect') { grants = m.grants; return { audiences: ['subetha.us'], grants: m.grants.map(({ audience: _a, ...g }) => g) }; }
    const url = new URL(m.url); expect(url.origin).toBe('https://subetha.us');
    expect(m.headers).not.toHaveProperty('authorization');
    return providerReply(service, { method: m.method, path: url.pathname, body: m.body ? JSON.parse(m.body) : undefined });
  });
  await context.route('https://devicebasedauth.org/frame/v1.2/', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><script>
    addEventListener('message',e=>{
      if(e.source!==parent||e.data.dba!=='frame')return;
      const p=e.ports[0];p.onmessage=async e=>{const m=e.data;
        if(m.type==='hello')p.postMessage({type:'ready',v:1,release:'1.2',embedder:location.ancestorOrigins[0],storage:'persistent'});
        if(m.type==='connect'){const c=await callbackDba(m);p.postMessage({type:'connected',...c,expires_at:Math.floor(Date.now()/1000)+3600});}
        if(m.type==='request')try{const r=await callbackDba(m);p.postMessage({type:'head',id:m.id,status:200,headers:{'content-type':r.contentType}});p.postMessage({type:'chunk',id:m.id,bytes:new TextEncoder().encode(r.body)});p.postMessage({type:'end',id:m.id});}catch{p.postMessage({type:'error',id:m.id,code:'network_error'});}
      };p.start();
    });</script>` }));
  await page.getByTestId('callback-consent').check();
  await page.getByTestId('callback-connect-dba').click();
  await expect(page.getByTestId('callback-status')).toContainText('Connected.');
  expect(grants.every(g => g.limits.spend_usd_per_month === 0.10)).toBe(true);
  expect(grants.some(g => g.resources?.includes(topic))).toBe(true);
  expect(service.messages).toHaveLength(0);
  await page.getByTestId('callback-send').click();
  await expect(page.getByTestId('callback-status')).toContainText('SubEtha saved the request');
  expect(service.requests.filter(r => r.method === 'POST')).toHaveLength(1);
});
