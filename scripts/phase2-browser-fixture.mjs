/** Canonical service requests go to pinned local Workers. Response bytes are never invented. */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { createStaticServer } from './serve.mjs';
import { DBA_ORIGIN, fromDbaFrame, routeDbaBrowser } from './phase2-browser-dba-route.mjs';
import { signInWithDba } from './phase2-browser-signin.mjs';
import { routeHashbinBrowser } from './phase2-browser-hashbin-route.mjs';

export async function openBrowserCheckpoint(sites, ownCleanup) {
  const local = new URL(sites.subetha);
  assert(local.protocol === 'http:' && local.hostname === 'localhost' && local.origin === sites.subetha);
  const server = createStaticServer(fileURLToPath(new URL('../app', import.meta.url)));
  let browser, closing;
  const close = () => closing ||= (async () => {
    try { await browser?.close(); }
    finally { if (server.listening) await new Promise(resolve => server.close(resolve)); }
  })();
  ownCleanup(close);
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const origin = `http://localhost:${server.address().port}`;
    browser = await chromium.launch();
    const requests = [], dbaRequests = [], publications = [], failures = [];
    return { close, requests, dbaRequests, publications, failures, async device(name, account) {
      const faults = { loseNextPublish: false, lostReplies: 0, loseNextActivation: false, loseNextCircleCheck: false, lostCircleReplies: 0 };
      const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 } });
      await context.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin === origin) return route.continue();
        if ([DBA_ORIGIN, sites.dba].includes(url.origin)) {
          dbaRequests.push({ account: name, method: request.method(), path: url.pathname });
          try { return await routeDbaBrowser(route, sites); }
          catch { failures.push('Local DBA browser transport failed'); return route.abort('failed').catch(() => {}); }
        }
        if (url.origin === 'https://hashbin.org') return routeHashbinBrowser(route, sites, { name, faults, requests, failures });
        if (url.origin !== 'https://subetha.us') {
          failures.push(`Unexpected non-local browser destination: ${url.origin}${url.pathname}`); return route.abort('blockedbyclient');
        }
        const framed = fromDbaFrame(request), entry = { account: name, method: request.method(), path: url.pathname, authentication: framed ? 'dba' : 'none' };
        requests.push(entry);
        if (!framed || !request.headers().authorization?.startsWith('DBA ') || !request.headers().dpop) {
          failures.push('SubEtha was reached without the DBA signing frame'); return route.abort('blockedbyclient');
        }
        try {
          // Only URL routing and local-origin CORS change. Statuses, receipts and ciphertext
          // come from the real Worker. No cookie, production request or external push is used.
          const response = await route.fetch({ url: `${local.origin}${url.pathname}${url.search}`,
            headers: { ...request.headers(), 'X-P2PMFA-Browser-Origin': 'https://subetha.us' }, maxRedirects: 0, maxRetries: 0, timeout: 15000 });
          entry.status = response.status();
          if (!response.ok()) {
            const error = await response.json().catch(() => ({}));
            entry.code = ['error', 'code', 'dba_code'].map(key => error[key]).filter(value => typeof value === 'string' && /^[a-z_]{1,80}$/.test(value)).join('/');
            failures.push(`SubEtha ${request.method()} ${url.pathname}: HTTP ${response.status()} (${entry.code})`);
          }
          if (request.method() === 'POST') publications.push({ account: name, body: request.postDataJSON() });
          if (request.method() === 'POST' && faults.loseNextPublish && response.status() === 200) {
            // Lose only a completed real success. Recovery must prove that exact stored
            // message independently, through a fresh connection after browser reload.
            faults.loseNextPublish = false; faults.lostReplies++;
            await response.dispose(); await route.abort('failed'); return;
          }
          await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': DBA_ORIGIN } });
        } catch {
          failures.push('Local browser transport failed'); await route.abort('failed').catch(() => {});
        }
      });
      const page = await context.newPage(); page.setDefaultTimeout(15000);
      await page.goto('/'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload();
      await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      await context.setOffline(true);
      await page.getByTestId('my-name').fill(name); await page.getByTestId('save-name').click();
      return { context, page, name, handle: account.handle, dbaAccount: account.handle === 'phase2bob' ? 'phase2-bob' : 'phase2-owner', accountId: account.account_id, faults };
    } };
  } catch (error) { await close(); throw error; }
}

/** Every route is practised through the visible UI before the short pages may reuse it. */
export async function verifyBrowserDirection(sender, receiver, pairId, topic) {
  for (const [device, purpose] of [[sender, 'send'], [receiver, 'receive']]) {
    const page = device.page;
    await page.goto(`/#/p/${pairId}/alerts`);
    await page.getByTestId('alert-purpose').selectOption(purpose);
    await page.getByTestId('alert-actor').fill(device.handle);
    await page.getByTestId('alert-topic').fill(topic);
    if (purpose === 'send') await page.getByTestId('alert-reader').fill(receiver.accountId);
    await page.getByTestId('alert-consent').check(); await page.getByTestId('alert-trusted').check();
    await signInWithDba(device, 'alert', 'Account checked');
  }
  await sender.page.getByTestId('alert-send-practice').click();
  await expect(sender.page.getByTestId('alert-sent-receipt')).toContainText('Service receipt:');
  const receipt = (await sender.page.getByTestId('alert-sent-receipt').innerText()).replace('Service receipt: ', '');
  await receiver.page.getByTestId('alert-expected-receipt').fill(receipt);
  await receiver.page.getByTestId('alert-verify-receiver').click();
  await expect(receiver.page.getByTestId('alert-status')).toContainText('Practice opened');
  await sender.page.getByTestId('alert-human-confirm').check(); await sender.page.getByTestId('alert-confirm-sender').click();
  await expect(sender.page.getByTestId('alert-status')).toContainText('Practice confirmed together');
}

export async function connectSignedBrowser(device, pairId) {
  const page = device.page;
  await page.goto(`/#/p/${pairId}/signed-check`);
  await page.getByText('Connect my account to ask or answer', { exact: true }).click();
  await page.getByTestId('signed-consent').check();
  assert.equal(await signInWithDba(device, 'signed'), null, 'One approval must cover every saved route');
}

export async function receiveSavedBrowser(device, pairId, { expectNew = true } = {}) {
  const page = device.page;
  await page.goto(`/#/p/${pairId}/receive`);
  await page.getByTestId('receive-consent').check();
  assert.equal(await signInWithDba(device, 'receive'), null, 'Receiving after sending must not need another approval');
  await page.getByTestId('receive-check').click();
  await expect(page.getByTestId('receive-status')).toContainText(expectNew ? 'new alert was saved' : 'No new alert was confirmed');
}

export async function receiveSignedBrowser(device, pairId, options) {
  await receiveSavedBrowser(device, pairId, options);
  const page = device.page;
  await page.goto(`/#/p/${pairId}/signed-check`);
}
