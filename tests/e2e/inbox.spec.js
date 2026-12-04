import { reloadOffline } from './helpers.js';
import { expect, test } from '@playwright/test';
import { savedAlertFixture, expectNoRemoteRequests, pairId } from './saved-alert-helpers.js';

test('home unread summary and explicit local opening work offline after stop; dismissal retains replay protection', async ({ page, context }) => {
  const f = await savedAlertFixture(page);
  await expectNoRemoteRequests(page, async () => {
    await page.evaluate(async () => (await import('/js/sharing.js')).sharing.stopAll());
    await page.goto('/#/');
    await expect(page.getByTestId('inbox-go')).toContainText('2 unread');
    await context.setOffline(true);
    await page.getByTestId('inbox-go').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saved alerts');
    await expect(page.getByText('Sam asks you to call back.', { exact: false })).toHaveCount(0);
    await expect(page.getByTestId('inbox-count')).toContainText('2 unread');
    await page.getByTestId(`inbox-open-${f.realId}`).click();
    await expect(page.getByTestId('inbox-items')).toContainText('Sam asks you to call back');
    await expect(page.getByTestId('inbox-count')).toContainText('1 unread');
    await page.getByTestId(`inbox-open-${f.practiceId}`).click();
    await expect(page.getByRole('heading', { name: 'PRACTICE. Callback request from Sam', exact: true })).toBeVisible();
    await expect(page.getByTestId('inbox-items')).toContainText('No real help is being requested');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('saved-inbox-mobile.png'), fullPage: true });
    await page.getByTestId(`inbox-dismiss-${f.realId}`).click();
    await expect(page.getByTestId('inbox-count')).toContainText('1 current saved alert');
    const replay = await page.evaluate(async f => (await import('/js/alert-storage.js'))
      .alertTransaction(state => state.tables.alertReplay.has(f.realId)), f);
    expect(replay).toBe(true);
    await reloadOffline(page, context);
    await expect(page.getByTestId('inbox-count')).toContainText('0 unread');
    await expect(page.getByTestId(`inbox-open-${f.practiceId}`)).toBeVisible();
    await expect(page.getByText('No real help is being requested', { exact: false })).toHaveCount(0);
  });
});

test('opened plaintext disappears when hidden or expired; expiry never becomes an identity result', async ({ page }) => {
  const f = await savedAlertFixture(page);
  await page.goto(`/#/p/${pairId}/inbox`);
  await page.getByTestId(`inbox-open-${f.realId}`).click();
  await expect(page.getByTestId('inbox-items')).toContainText('Sam asks you to call back');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.getByTestId('inbox-items')).toBeEmpty();
  await expect(page.getByTestId('inbox-status')).toContainText('hidden');
  await page.evaluate(() => { delete document.hidden; });
  await page.reload();
  await page.getByTestId(`inbox-open-${f.realId}`).click();
  await expect(page.getByTestId('inbox-items')).toContainText('Sam asks you to call back');
  await page.evaluate(now => { Date.now = () => (now + 600) * 1000; }, f.now);
  await expect(page.getByTestId('inbox-items')).not.toContainText('Sam asks you to call back');
  await expect(page.getByTestId('inbox-count')).toContainText('0 current saved alerts');
  await expect(page.getByTestId('inbox-items')).toContainText('does not prove that nobody sent one');
});

test('leaving during decryption aborts the open without marking it read or displaying a late result', async ({ page }) => {
  const f = await savedAlertFixture(page);
  await page.goto(`/#/p/${pairId}/inbox`);
  await page.evaluate(() => {
    const decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
    window.inboxDecrypt = decrypt;
    crypto.subtle.decrypt = async (...args) => {
      const bytes = await decrypt(...args); window.inboxDecryptStarted = true;
      await new Promise(resolve => { window.releaseInboxDecrypt = resolve; }); return bytes;
    };
  });
  await page.getByTestId(`inbox-open-${f.realId}`).click();
  await expect.poll(() => page.evaluate(() => window.inboxDecryptStarted)).toBe(true);
  await page.getByRole('link', { name: 'Slow down', exact: true }).click();
  await page.evaluate(() => { window.releaseInboxDecrypt(); crypto.subtle.decrypt = window.inboxDecrypt; });
  await expect(page.getByTestId('slow-down-heading')).toBeVisible();
  expect(await page.evaluate(async f => (await (await import('/js/saved-alerts.js')).listSavedAlerts(f.pairId)).find(row => row.id === f.realId).read, f)).toBe(false);
});

test('notification click handler opens the paired saved inbox and device unlock still gates it', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Virtual platform authentication uses Chromium CDP; real-device notification checks remain.');
  await savedAlertFixture(page);
  const worker = context.serviceWorkers().find(w => w.url().endsWith('/sw.js'));
  const destination = await worker.evaluate(async pairId => {
    let pending, opened, closed = false;
    const original = self.clients.openWindow;
    self.clients.openWindow = async url => { opened = url; return null; };
    const event = new Event('notificationclick');
    event.notification = { data: { pairId }, close: () => { closed = true; } };
    event.waitUntil = promise => { pending = promise; };
    self.dispatchEvent(event); await pending; self.clients.openWindow = original;
    return { opened, closed };
  }, pairId);
  expect(destination).toEqual({ opened: `http://localhost:8710/#/p/${pairId}/inbox`, closed: true });
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto('/#/unlock-settings');
  await page.getByTestId('unlock-toggle').click();
  await expect(page.getByTestId('unlock-status')).toHaveText('Device unlock is on.');
  await page.getByTestId('lock-now').click();
  await page.evaluate(() => { location.hash = '#/p/' + '03'.repeat(16) + '/inbox'; });
  await expect(page.getByTestId('locked')).toBeVisible();
  await expect(page.getByTestId('inbox-items')).toHaveCount(0);
  await page.getByTestId('unlock').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saved alerts from Sam');
});

test('an authenticated not-me answer shows its warning without offering a bare approval', async ({ page }) => {
  await savedAlertFixture(page);
  const id = await page.evaluate(async pairId => {
    const s = await import('/js/store.js'), a = await import('/js/alert-storage.js'), i = await import('/js/alert-inbox.js');
    const p = await import('/js/core/presence.js'), m = await import('/js/presence-mailbox.js'), b = await import('/js/core/bytes.js');
    const pair = await s.getPair(pairId), own = await p.newPresenceKey(), peer = await p.newPresenceKey();
    await s.putPair({ ...pair, presence: { binding: crypto.randomUUID(), epoch: 0, privateKey: own.privateKey, peerKey: peer.publicKey } });
    const context = { pairId: b.fromHex(pairId), epoch: 0, direction: 'a2b' };
    const receive = await a.createAlertChannel(context, { providerBinding: { topic: '@sender/alerts', actorHandle: 'reader', purpose: 'receive' } });
    const send = await a.createAlertChannel({ ...context, direction: 'b2a' });
    await m.queuePresence(send, { kind: 'money', practice: false, operationId: crypto.randomUUID() });
    const [request] = await m.listPresence(pairId), created = a.alertNow();
    const envelope = await p.sealPresence(pair.secret, peer.privateKey, context, {
      phase: 'answer', id: p.newPresenceQuestion({ kind: 'money', created }).id, created, expires: request.expires,
      kind: 'money', practice: false, decision: 'not-me', requestId: request.eventId, requestDigest: request.digest,
    });
    return (await i.storeIncomingAlert(receive, pair.secret, envelope)).id;
  }, pairId);
  await page.goto(`/#/p/${pairId}/inbox`);
  await page.getByTestId(`inbox-open-${id}`).click();
  await expect(page.getByTestId('inbox-items')).toContainText('They answered That was not me. Slow down and use another way.');
  await expect(page.getByRole('link', { name: 'Read signed questions and answers', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /approve|yes/i })).toHaveCount(0);
});
