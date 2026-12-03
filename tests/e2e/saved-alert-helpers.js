import { expect } from '@playwright/test';

export const pairId = '03'.repeat(16);

export async function savedAlertFixture(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/'); await page.evaluate(() => navigator.serviceWorker.ready);
  await expect(page.getByTestId('my-name')).toBeVisible();
  return page.evaluate(async pairId => {
    const s = await import('/js/store.js'), a = await import('/js/alert-storage.js'), i = await import('/js/alert-inbox.js');
    const c = await import('/js/core/circle-alert.js'), p = await import('/js/core/protocol.js');
    const secret = await p.importSecret(new Uint8Array(32).fill(7)), now = a.alertNow();
    const context = { pairId: new Uint8Array(16).fill(3), epoch: 0, direction: 'a2b' };
    await s.setSetting('myName', 'Pat');
    await s.putPair({ id: pairId, name: 'Sam', role: 'b', epoch: 0, trust: 'in-person', secret });
    const opts = { now: () => now };
    const handle = await a.createAlertChannel(context, { ...opts, providerBinding: { topic: '@sender/alerts', actorHandle: 'reader', purpose: 'receive' } });
    const practice = await i.storeIncomingAlert(handle, secret, await c.sealCircleAlert(secret, context,
      { created: now, expires: now + 600, reason: 'asked-to-wait', practice: true }), opts);
    await a.verifyAlertChannel(handle, { inboxId: practice.id }, opts);
    const envelope = await c.sealCircleAlert(secret, context, { created: now, expires: now + 600, reason: 'asked-to-wait', practice: false });
    const real = await i.storeIncomingAlert(handle, secret, envelope, opts);
    return { handle, pairId, now, realId: real.id, practiceId: practice.id, envelope };
  }, pairId);
}

export async function expectNoRemoteRequests(page, work) {
  const urls = [], record = req => { if (!req.url().startsWith('http://localhost:8710/')) urls.push(req.url()); };
  page.on('request', record);
  try { await work(); expect(urls).toEqual([]); } finally { page.off('request', record); }
}
