/** Visible account-circle screen, actual frame approvals and real local HashBin receipts. */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { localApi, linkLocal, until } from './phase2-api.mjs';
import { openBrowserCheckpoint } from './phase2-browser-fixture.mjs';
import { bindingGrants } from '../app/js/providers/account-circle.js';
import { verifyDraftHandoff } from './phase2-browser-handoff.mjs';
import { audience } from '../app/js/services.js';

const rows = page => page.evaluate(async () => (await import('/js/account-circle-storage.js')).listAccountCircles());
const selectSaved = async (page, setup) => {
  await page.getByTestId(`binding-select-${setup.binding}`).click();
  await page.getByTestId('binding-consent').check();
};

async function connect(device, setup, mode, { reuse = false } = {}) {
  const { page, context } = device, id = { setup: 'binding-connect', review: 'binding-review-connect', check: 'binding-check-connect' }[mode];
  await page.getByTestId('binding-consent').check(); await page.getByTestId(id).click();
  const status = { setup: 'Exact draft and live circle checked', review: 'Connected for read-only review', check: 'Connected for one separate HashBin status update' }[mode];
  if (!reuse) {
    const frame = page.frameLocator('iframe[title="DBA device approval"]');
    await expect(frame.getByRole('heading', { name: `Connect to ${audience('dba')}?` })).toBeVisible();
    const popupEvent = context.waitForEvent('page');
    await frame.getByRole('button', { name: `Review on ${audience('dba')}…`, exact: true }).click();
    const popup = await popupEvent;
    // Approval pages in the same browser retain the local owner's sign-in.
    await expect(popup.getByLabel('Local account name').or(popup.getByLabel('Device name'))).toBeVisible();
    if (await popup.getByLabel('Local account name').isVisible()) {
      await popup.getByLabel('Local account name').fill(setup.dba_account);
      await popup.getByRole('button', { name: 'Use local account', exact: true }).click();
    }
    await expect(popup.locator('#requested-by')).toContainText(new URL(page.url()).origin);
    await expect(popup.locator('#price')).not.toBeEmpty();
    const approved = await popup.locator('textarea[name="grants"]').inputValue().then(JSON.parse);
    assert.deepEqual(approved, bindingGrants(setup, mode).map(({ audience: _a, ...g }) => g), 'The actual owner approval must show exact bounded permissions');
    await popup.getByLabel('Device name').fill(`P2PMFA account-circle ${mode}`);
    await popup.getByRole('button', { name: /^Approve for/ }).click();
    await expect(popup.getByRole('heading', { name: 'Approved', exact: true })).toBeVisible();
    await expect(page.getByTestId('binding-status')).toContainText(status, { timeout: 20000 });
    await popup.close();
  } else await expect(page.getByTestId('binding-status')).toContainText(status);
}

export async function verifyAccountCircleBrowser(sites, ownCleanup, { evidence = false } = {}) {
  const api = localApi(sites), owner = 'phase2-screen-circle', helpers = ['phase2-screen-pat', 'phase2-screen-sam'];
  const auth = `LocalDev ${owner}`, own = (site, path, options = {}) => api(site, path, { auth, ...options });
  for (const account of [owner, ...helpers]) await api('dba', '/api/v1/dev/deposit', { method: 'POST', auth: `LocalDev ${account}`, body: { amount_microdollars: 3000000 } });
  await linkLocal(api, sites, 'hashbin', '/api/auth/dba/link', auth, auth);
  // HashBin charges the linked DBA account through tally, so fund it after linking.
  await own('hashbin', '/api/balance/dev-deposit', { method: 'POST', body: { amount_cents: 1000 } });
  const gate = (await own('dba', '/api/v1/gates', { method: 'POST', body: { kind: 'circle', label: 'Real account-circle screen', n: 2, min_wait_s: 15 } })).id;
  for (const account of helpers) {
    const invite = await own('dba', `/api/v1/circles/${gate}/invitations`, { method: 'POST', id: account, body: { account, label: account } });
    const token = decodeURIComponent(new URL(invite.join_url).hash.slice('#circle-join/'.length));
    await api('dba', '/api/v1/circle-invitations/accept', { method: 'POST', auth: `LocalDev ${account}`, body: { token } });
  }
  await own('dba', `/api/v1/gates/${gate}/activate`, { method: 'POST', body: {} });
  const originalBalance = (await own('hashbin', '/api/balance')).balance_cents;
  const savedService = () => own('hashbin', '/api/account/circle');
  const harness = await openBrowserCheckpoint(sites, ownCleanup);
  try {
    const device = await harness.device('Avery', {}), { context, faults } = device;
    await context.setOffline(false);
    const handoff = await verifyDraftHandoff(sites, harness, device, { owner, gate, own });
    const { page, setup } = handoff; device.page = page;
    assert.equal(harness.requests.length, 0, 'Importing must send no request');
    assert.equal(harness.dbaRequests.length, 0, 'Importing must not open or contact DBA');
    await expect(page.locator('iframe[title="DBA device approval"]')).toHaveCount(0);
    await expect(page.getByTestId('binding-selected')).toContainText(`$${(setup.price_microdollars / 1000000).toFixed(6)}`);
    assert.equal((await savedService()).binding, null);
    await connect(device, setup, 'setup');
    console.log('ok account-circle screen initial real frame approval and live policy');
    assert.equal((await savedService()).binding, null, 'Real frame approval must not activate');
    const other = await context.newPage();
    await other.goto('/#/account-circle'); await selectSaved(other, setup);
    await connect({ ...device, page: other }, setup, 'setup', { reuse: true });
    const posts = () => harness.requests.filter(r => r.service === 'hashbin' && r.method === 'POST');
    assert.equal(posts().length, 0, 'Connecting two tabs must not change protection');
    faults.loseNextActivation = true;
    await Promise.all([page, other].map(tab => tab.getByTestId('binding-activate').click()));
    await expect.poll(() => faults.lostCircleReplies).toBe(1);
    for (const tab of [page, other]) {
      await expect(tab.getByTestId('binding-status')).toContainText('not confirmed');
      await tab.reload(); await selectSaved(tab, setup);
      await expect(tab.getByTestId('binding-selected')).toContainText('Activation unconfirmed');
      await expect(tab.getByTestId('binding-activate')).toBeDisabled();
    }
    assert.equal(posts().length, 1, 'A durable browser claim must permit only one real activation');
    assert.equal((await savedService()).binding.state, 'active');
    await handoff.verifyActiveRestore();
    await other.close();
    await connect(device, setup, 'review');
    await expect(page.getByTestId('binding-selected')).toContainText('HashBin saved state: active');
    assert.deepEqual([...new Set(harness.dbaRequests.map(r => r.path).filter(path => /^\/frame\/v[\d.]+\/$/.test(path)))], ['/frame/v1.6/']);
    assert.equal(posts().length, 1, 'Read-only recovery must not repeat activation');
    const original = (await rows(page))[0].view.binding;

    // The owner starts/cancels release through DBA, separately from this read-only app.
    const quote = await own('dba', `/api/v1/circles/${gate}/change-quote`);
    const change = await own('dba', `/api/v1/circles/${gate}/changes`, { method: 'POST', id: 'screen-release', body: {
      version: quote.version, max_cost_microdollars: quote.price_microdollars, detach_service: setup.binding } });
    const waiting = await until(() => own('dba', `/api/v1/circles/${gate}/changes/${change.id}`), r => r.status === 'waiting', 'screen release announcements');
    assert.equal(waiting.effective_at - waiting.announced_at, 86400000);
    await page.getByTestId('binding-review').click(); await expect(page.getByTestId('binding-selected')).toContainText('Earliest release:');
    const reviewed = (await rows(page))[0];
    assert.equal(reviewed.review.release.id, change.id); assert.equal(reviewed.review.release.effective_at, waiting.effective_at);
    assert.deepEqual((await savedService()).binding, original, 'Read-only review must leave HashBin state unchanged');
    assert.equal(posts().length, 1);
    await own('dba', `/api/v1/circles/${gate}/changes/${change.id}`, { method: 'DELETE' });
    await page.getByTestId('binding-review').click(); await expect(page.getByTestId('binding-selected')).toContainText('No release of this binding');
    await connect(device, setup, 'check');
    assert.equal(posts().length, 1, 'Connecting for an update must not perform it');
    faults.loseNextCircleCheck = true;
    await page.getByTestId('binding-check').click(); await expect.poll(() => faults.lostCircleReplies).toBe(2);
    await expect(page.getByTestId('binding-status')).toContainText('not confirmed');
    assert((await rows(page))[0].check, 'The uncertain update must retain its durable claim');
    await page.reload(); await selectSaved(page, setup); await expect(page.getByTestId('binding-check-connect')).toBeDisabled();
    await connect(device, setup, 'review');
    assert.equal((await rows(page))[0].check, null); assert.equal(posts().length, 2, 'Read-only update recovery must not repeat the POST');
    assert.deepEqual((await savedService()).binding, (await rows(page))[0].view.binding);
    assert.equal((await own('hashbin', '/api/balance')).balance_cents, originalBalance, 'Setup/review must not spend publishing balance');
    await page.getByTestId('binding-stop').click();
    assert.equal((await savedService()).binding.state, 'active', 'Stopping sharing must not remove account protection');
    const count = harness.requests.length, dbaCount = harness.dbaRequests.length;
    await context.setOffline(true); await page.reload(); await page.getByTestId(`binding-select-${setup.binding}`).click();
    await expect(page.getByTestId('binding-selected')).toContainText('HashBin saved state: active');
    await expect(page.getByTestId('binding-selected')).toContainText('No release of this binding');
    assert.equal(harness.requests.length, count, 'Offline snapshots must send no request');
    assert.equal(harness.dbaRequests.length, dbaCount, 'Offline snapshots must not contact DBA');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Account-circle proof must fit a phone viewport');
    assert.deepEqual(harness.failures, []);
    console.log('ok actual account-circle screen: real frame 1.6 approvals, exact scopes/prices, two-tab single activation, lost-success recovery, read-only full-day release/cancellation review, separate lost status-update recovery, stop preserves protection and offline proof');
    if (evidence) {
      const { verifyEvidencePublishingBrowser } = await import('./phase2-browser-evidence.mjs');
      await verifyEvidencePublishingBrowser({ sites, harness, device, setup, api, own, helpers });
    }
  } finally {
    if (harness.failures.length) console.error('Account-circle browser failures:', harness.failures.join('; '));
    await harness.close();
  }
}
