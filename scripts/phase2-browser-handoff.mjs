/** Actual HashBin page/sign-in/download; only transport and the app entry navigation are local. */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { fromDbaFrame } from './phase2-browser-dba-route.mjs';
import { routeHashbinBrowser } from './phase2-browser-hashbin-route.mjs';
import { publicCircleSetup } from './phase2-account-circle-adapter.mjs';
import { verifySetup } from '../app/js/providers/account-circle.js';

export async function verifyDraftHandoff(sites, harness, device, { owner, gate, own }) {
  const { context, page } = device, appOrigin = new URL(page.url()).origin, requests = [];
  const local = new URL(sites.hashbin);
  assert.equal(local.protocol, 'http:'); assert.equal(local.hostname, 'localhost');
  await context.route('https://hashbin.org/**', async route => {
    let entry;
    try {
      const request = route.request(), url = new URL(request.url());
      if (!request.isNavigationRequest() && fromDbaFrame(request)) return await routeHashbinBrowser(route, sites, { name: device.name, faults: device.faults, requests: harness.requests, failures: harness.failures });
      entry = { method: request.method(), path: url.pathname };
      requests.push(entry);
      const auth = request.headers().authorization;
      assert(!auth || auth === `LocalDev ${owner}`, 'The handoff page must use only its own signed-in account');
      assert(entry.method === 'GET' || entry.method === 'POST' && entry.path === '/api/account/circle/prepare', 'The handoff must not activate, update or publish');
      let target = url, response;
      for (let redirects = 0; redirects <= 4; redirects++) {
        response = await route.fetch({ url: `${local.origin}${target.pathname}${target.search}`,
          headers: { ...request.headers(), 'X-P2PMFA-Browser-Origin': 'https://hashbin.org' }, maxRedirects: 0, maxRetries: 0, timeout: 15000 });
        entry.status = response.status();
        if (response.ok()) break;
        const location = response.headers().location;
        assert([301, 302, 303, 307, 308].includes(entry.status) && entry.method === 'GET' && !url.pathname.startsWith('/api/') && typeof location === 'string', 'Unexpected handoff response');
        target = new URL(location, target); assert.equal(target.origin, url.origin);
        await response.dispose(); response = null;
      }
      // Native redirect follow-ups can bypass Playwright routes. Resolve only static
      // same-origin canonicalization on loopback; never send a remote Location onward.
      assert(response?.ok(), 'Unresolved handoff redirect');
      await route.fulfill({ response });
    } catch {
      harness.failures.push(`Local HashBin handoff transport failed (${entry?.path || 'frame'}: ${entry?.status || 'no response'})`); await route.abort('failed').catch(() => {});
    }
  });
  await context.route('https://app.p2pmfa.org/**', async route => {
    try {
      const request = route.request(), url = new URL(request.url());
      assert(request.isNavigationRequest() && request.method() === 'GET' && url.pathname === '/' && !url.search);
      // The real link names the production origin. Redirect only its navigation to this
      // launch's loopback app so local-only setup issuers remain valid. No app body changes.
      await route.fulfill({ status: 302, headers: { Location: `${appOrigin}/#/account-circle` }, body: '' });
    } catch { harness.failures.push('Unexpected app handoff destination'); await route.abort('failed').catch(() => {}); }
  });
  const snapshot = async () => ({ hashbin: (await own('hashbin', '/api/balance')).balance_cents,
    dba: (await own('dba', '/api/v1/account')).balance_microdollars,
    services: (await own('dba', `/api/v1/circles/${gate}/services`)).bindings,
    uploads: (await own('hashbin', '/api/user/uploads')).total_count });
  const before = await snapshot(), saved = () => own('hashbin', '/api/account/circle');
  assert.equal((await saved()).draft, null);
  await page.goto('/#/account-circle');
  const popupEvent = context.waitForEvent('page');
  await page.getByRole('link', { name: 'Prepare or find my HashBin draft', exact: true }).click();
  const handoff = await popupEvent; handoff.setDefaultTimeout(15000);
  try { await expect(handoff).toHaveURL(/^https:\/\/hashbin\.org\/\?return=%2Fcircle(?:\.html)?$/); }
  catch (error) { console.error('HashBin handoff responses:', requests); throw error; }
  await expect(handoff.locator('#sign-in-btn')).toBeVisible();
  const dialog = handoff.waitForEvent('dialog').then(async prompt => { assert.equal(prompt.type(), 'prompt'); await prompt.accept(owner); });
  await Promise.all([dialog, handoff.locator('#sign-in-btn').click()]);
  await expect(handoff.locator('.user-name')).toHaveText(owner);
  // HashBin's local sign-in leaves the home page open. Revisit the original handoff URL.
  await handoff.goto('https://hashbin.org/circle.html');
  await expect(handoff.locator('#circle-status')).toContainText('Ready to prepare');
  await handoff.getByLabel('Your DBA circle gate ID').fill(gate);
  await handoff.getByRole('button', { name: 'Prepare a draft and price', exact: true }).click();
  await expect(handoff.locator('#circle-status')).toContainText('No binding fee was charged');
  const copy = await handoff.getByLabel('Public draft to copy into P2PMFA').inputValue();
  const setup = verifySetup(JSON.parse(copy), { allowLocal: true });
  assert.deepEqual(setup, publicCircleSetup((await saved()).draft));
  assert.equal(setup.account_id, owner); assert.equal(setup.dba_account, owner); assert.equal(setup.gate, gate);
  for (const expected of [owner, gate, setup.binding, String(setup.price_microdollars), 'Publishing and retention extension']) await expect(handoff.locator('#circle-details')).toContainText(expected);
  await expect(handoff.locator('#circle-download')).toBeEnabled();
  const downloadEvent = handoff.waitForEvent('download');
  await handoff.getByRole('button', { name: 'Save the setup draft', exact: true }).click();
  const download = await downloadEvent, stream = await download.createReadStream(), chunks = [];
  assert(stream); let size = 0;
  for await (const chunk of stream) { size += chunk.length; assert(size <= 4096); chunks.push(chunk); }
  const bytes = Buffer.concat(chunks);
  assert.equal(download.suggestedFilename(), `p2pmfa-circle-${setup.binding}.json`);
  assert.deepEqual(JSON.parse(bytes.toString('utf8')), setup);
  await handoff.reload(); await expect(handoff.locator('#circle-draft')).toHaveValue(copy);
  await handoff.getByLabel('Your DBA circle gate ID').fill('');
  await expect(handoff.locator('#circle-draft')).toHaveValue(''); await expect(handoff.locator('#circle-review')).toBeHidden();
  await handoff.getByLabel('Your DBA circle gate ID').fill(gate);
  await handoff.getByRole('button', { name: 'Prepare a draft and price', exact: true }).click();
  await expect(handoff.locator('#circle-status')).toContainText('No binding fee was charged');
  assert.deepEqual(JSON.parse(await handoff.locator('#circle-draft').inputValue()), setup, 'Repeated preparation must preserve this draft identity');
  assert.equal((await saved()).binding, null); assert.deepEqual(await snapshot(), before, 'Preparing, restoring and downloading must not bind, publish or charge');

  const providerCount = harness.requests.length, dbaCount = harness.dbaRequests.length, ownCount = requests.length;
  await page.getByTestId('binding-draft').fill(copy); await page.getByTestId('binding-import').click();
  await expect(page.getByTestId('binding-status')).toContainText('Draft saved locally');
  await expect(page.getByTestId('binding-draft')).toHaveValue('');
  const link = handoff.getByRole('link', { name: 'Open P2PMFA account circle setup', exact: true });
  await expect(link).toHaveAttribute('href', 'https://app.p2pmfa.org/#/account-circle');
  const appEvent = context.waitForEvent('page'); await link.click(); const app = await appEvent;
  await expect(app).toHaveURL(`${appOrigin}/#/account-circle`);
  await app.getByTestId('binding-file').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/json', buffer: bytes });
  await app.getByTestId('binding-import').click(); await expect(app.getByTestId('binding-status')).toContainText('Draft saved locally');
  await expect(app.getByTestId('binding-file')).toHaveValue('');
  const rows = await app.evaluate(async () => (await import('/js/account-circle-storage.js')).listAccountCircles());
  assert.equal(rows.length, 1); assert.deepEqual(rows[0].setup, setup); assert.equal(rows[0].attempted, false);
  assert.equal(harness.requests.length, providerCount); assert.equal(harness.dbaRequests.length, dbaCount); assert.equal(requests.length, ownCount, 'Both imports must remain local');
  assert(await handoff.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'HashBin handoff must fit a phone viewport');
  await page.close();
  console.log('ok real HashBin handoff: own visible local sign-in, exact draft/price, unchanged balances and no binding, saved identity on reload/reprepare, genuine JSON download, copy/file import deduplication and local app-link handoff');
  return { page: app, setup, async verifyActiveRestore() {
    const posts = requests.filter(r => r.method === 'POST').length;
    await handoff.reload(); await expect(handoff.locator('#circle-status')).toContainText('pending or active binding');
    assert.deepEqual(JSON.parse(await handoff.locator('#circle-draft').inputValue()), setup);
    assert.equal(requests.filter(r => r.method === 'POST').length, posts, 'Restoring an active binding draft must not prepare again');
    await handoff.close();
  } };
}
