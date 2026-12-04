import { routeProvider } from './provider-route.js';
import { expect } from '@playwright/test';
import { savedAlertFixture, pairId } from './saved-alert-helpers.js';

export async function receiveFixture(page, context, { receiverOwned = false } = {}) {
  const f = await savedAlertFixture(page), topic = receiverOwned ? '@reader/inbox' : '@sender/alerts';
  if (receiverOwned) f.handle = await page.evaluate(async f => {
    const a = await import('/js/alert-storage.js'), i = await import('/js/alert-inbox.js'), c = await import('/js/core/circle-alert.js');
    const pair = await (await import('/js/store.js')).getPair(f.pairId);
    await a.closeAlertChannel(f.handle);
    const ctx = { pairId: new Uint8Array(16).fill(3), epoch: 0, direction: 'a2b' };
    const handle = await a.createAlertChannel(ctx, { providerBinding: { topic: '@reader/inbox', actorHandle: 'reader', purpose: 'receive',
      topology: 'receiver-inbox', peerAccountId: 'acct_01K00000000000000000000001' } });
    const created = a.alertNow(), envelope = await c.sealCircleAlert(pair.secret, ctx, { created, expires: created + 600, reason: 'asked-to-wait', practice: true });
    const row = await i.storeIncomingAlert(handle, pair.secret, envelope);
    await a.verifyAlertChannel(handle, { inboxId: row.id });
    return handle;
  }, f);
  const message = await page.evaluate(async ({ f, topic, receiverOwned }) => {
    const a = await import('/js/alert-storage.js'), c = await import('/js/core/circle-alert.js'), p = await import('/js/providers/subetha.js');
    const pair = await (await import('/js/store.js')).getPair(f.pairId), queued = a.alertNow();
    const envelope = await c.sealCircleAlert(pair.secret, { pairId: new Uint8Array(16).fill(3), epoch: 0, direction: 'a2b' },
      { created: queued, expires: queued + 600, reason: 'asked-to-wait', practice: false });
    return { ...await p.publicationFor({ operationId: crypto.randomUUID(), queued, expires: queued + 600, envelope },
      { topic, ...(receiverOwned ? { topology: 'receiver-inbox' } : {}) }), event: 'message' };
  }, { f, topic, receiverOwned });
  const service = { messages: [message], requests: [], actor: 'reader', fail: false, pause: null };
  service.reply = async ({ method, path }) => {
    service.requests.push({ method, path });
    let value, contentType = 'application/json';
    if (path === '/v1/whoami') value = { handle: service.actor };
    else if (path.startsWith('/v1/topics/')) value = { name: topic, owner: 'acct_01K00000000000000000000000', policy: {
      public_read: false, allowed_readers: ['acct_01K00000000000000000000001'], allowed_publishers: ['acct_01K00000000000000000000001'],
      allow_transports: ['poll', 'webpush'], retention_s: 600, max_cost_per_message_micros: 1000,
    } };
    else {
      expect(path).toBe(`/${topic}/json`);
      if (service.pause) await service.pause();
      if (service.fail) throw new Error('Invented inbox read failure');
      contentType = 'application/x-ndjson'; value = service.messages.map(m => JSON.stringify(m)).join('\n');
    }
    return { contentType, body: typeof value === 'string' ? value : JSON.stringify(value) };
  };
  await routeProvider(context, 'https://subetha.us/**', async route => {
    let response;
    try { response = await service.reply({ method: route.request().method(), path: new URL(route.request().url()).pathname }); }
    catch { await route.abort().catch(() => {}); return; }
    await route.fulfill({ status: 200, ...response }).catch(() => {});
  });
  await page.goto(`/#/p/${pairId}/inbox`);
  await page.getByTestId('inbox-connect').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check for new alerts from Sam');
  return { f, service, message, topic };
}

export async function connectReceive(page) {
  await page.getByTestId('receive-consent').check();
  await page.getByText('Use a short-lived SubEtha token instead', { exact: true }).click();
  await page.getByTestId('receive-token').fill(`se_${'x'.repeat(40)}`);
  await page.getByTestId('receive-connect-token').click();
  await expect(page.getByTestId('receive-status')).toContainText('Connected. No inbox read');
  await expect(page.getByTestId('receive-token')).toHaveValue('');
}
