import { expect, test } from '@playwright/test';
import { reloadOffline } from './helpers.js';
import { setupBinding, importBinding, bindingSetup, rows } from './account-circle-helpers.js';

test('explicit activation, read-only full-day release review, cancellation, separate update and offline proof', async ({ page, context }) => {
  const service = await setupBinding(page, context); await importBinding(page);
  expect(service.connections).toHaveLength(0); expect(service.posts).toHaveLength(0);
  await page.getByTestId('binding-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('Exact draft and live circle checked');
  expect(service.posts).toHaveLength(0); expect(service.connections[0][1].actions).toEqual(['hashbin:circle:manage']);
  await page.getByTestId('binding-activate').click(); await expect(page.getByTestId('binding-status')).toContainText('confirmed active protection');
  expect(service.posts).toHaveLength(1); expect(service.reads.filter(v => v === 'policy')).toHaveLength(2);
  await page.getByTestId('binding-review-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('read-only review');
  expect(service.connections.at(-1).map(g => g.actions)).toEqual([['hashbin:circle:read']]);
  const now = Date.now(); service.release = { id: 'change_exact', kind: 'detach-service', status: 'waiting', requested_at: now - 10, announced_at: now,
    effective_at: now + 86400000, delivery_failed: false };
  await page.getByTestId('binding-review').click(); await expect(page.getByTestId('binding-selected')).toContainText('Earliest release');
  expect(service.posts).toHaveLength(1); expect((await rows(page))[0].view.binding.state).toBe('active');
  service.release = null; await page.getByTestId('binding-review').click(); await expect(page.getByTestId('binding-selected')).toContainText('No release of this binding');
  service.released = true; await page.getByTestId('binding-review').click(); await expect(page.getByTestId('binding-selected')).toContainText('Separately update HashBin');
  expect((await rows(page))[0].view.binding.state).toBe('active');
  await page.getByTestId('binding-check-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('Nothing has been changed by connecting');
  expect(service.connections.at(-1).map(g => g.actions)).toEqual([['hashbin:circle:read'], ['hashbin:circle:check']]);
  await page.getByTestId('binding-check').click(); await expect(page.getByTestId('binding-status')).toContainText('state confirmed: released');
  expect(service.posts).toHaveLength(2);
  await context.setOffline(true); await reloadOffline(page, context);
  await page.getByTestId(`binding-select-${bindingSetup.binding}`).click(); await expect(page.getByTestId('binding-selected')).toContainText('HashBin saved state: released');
  await page.screenshot({ path: test.info().outputPath('binding-release-proof.png'), fullPage: true });
  expect(service.posts).toHaveLength(2); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('lost successful activation remains durable and recovers without management power or another activation', async ({ page, context }) => {
  const service = await setupBinding(page, context, { lose: true }); await importBinding(page);
  await page.getByTestId('binding-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('Exact draft');
  await page.getByTestId('binding-activate').click(); await expect(page.getByTestId('binding-status')).toContainText('not confirmed');
  expect((await rows(page))[0].attempted).toBe(true); expect(service.posts).toHaveLength(1);
  await page.reload(); await page.getByTestId(`binding-select-${bindingSetup.binding}`).click();
  await expect(page.getByTestId('binding-selected')).toContainText('Activation unconfirmed');
  await page.getByTestId('binding-consent').check(); await expect(page.getByTestId('binding-connect')).toBeDisabled();
  await page.getByTestId('binding-review-connect').click(); await expect(page.getByTestId('binding-selected')).toContainText('HashBin saved state: active');
  expect(service.connections.at(-1)).toHaveLength(1); expect(service.posts).toHaveLength(1);
  await expect(page.getByTestId('binding-activate')).toBeDisabled();
});

test('refuses broad permission, wrong account, changed price and changed original policy before activation', async ({ page, context }) => {
  const service = await setupBinding(page, context); await importBinding(page);
  for (const [key, value] of [['broad', true], ['account', 'other'], ['draft', { price_microdollars: 99 }], ['policyAccount', 'other'], ['pending', { status: 'announcing' }]]) {
    const connections = service.connections.length;
    service[key] = value; await page.getByTestId('binding-connect').click();
    await expect.poll(() => service.connections.length).toBe(connections + 1);
    await expect(page.getByTestId('binding-connect')).toBeEnabled();
    await expect(page.getByTestId('binding-status')).toContainText('not confirmed');
    await expect(page.getByTestId('binding-activate')).toBeDisabled(); delete service[key];
  }
  await page.getByTestId('binding-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('Exact draft');
  service.policy = { policy_version: 2 }; await page.getByTestId('binding-activate').click();
  await expect(page.getByTestId('binding-status')).toContainText('not confirmed'); expect(service.posts).toHaveLength(0); expect((await rows(page))[0].attempted).toBe(false);
});

test('atomic cross-tab activation claim and stop suppress a late success', async ({ page, context }) => {
  let resume; const service = await setupBinding(page, context, { pause: () => new Promise(resolve => { resume = resolve; }) }); await importBinding(page);
  await page.getByTestId('binding-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('Exact draft');
  await page.getByTestId('binding-activate').click(); await expect.poll(() => service.posts.length).toBe(1);
  const other = await context.newPage(); await other.goto('/#/account-circle');
  expect(await other.evaluate(async () => {
    const m = await import('/js/account-circle-storage.js'), r = (await m.listAccountCircles())[0];
    try { await m.claimBindingActivation(r.setup, r.policy, (await import('/js/sharing.js')).sharing.state().revision, new AbortController().signal); return false; } catch { return true; }
  })).toBe(true);
  await other.getByTestId('binding-stop').click(); resume();
  await expect(page.getByTestId('binding-status')).toContainText('Sharing is stopped');
  const saved = (await rows(page))[0]; expect(saved.attempted).toBe(true); expect(saved.view.binding).toBeNull(); expect(service.posts).toHaveLength(1);
});

test('unavailable durable claims prevent dispatch; malformed and late reviews preserve the original proof', async ({ page, context }) => {
  const service = await setupBinding(page, context); await importBinding(page);
  await page.getByTestId('binding-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('Exact draft');
  await page.evaluate(() => { const tx = IDBDatabase.prototype.transaction; window.originalBindingTransaction = tx;
    IDBDatabase.prototype.transaction = function(...args) { if (args[2]?.durability === 'strict') throw new Error('Disk full'); return tx.apply(this, args); }; });
  await page.getByTestId('binding-activate').click(); await expect(page.getByTestId('binding-status')).toContainText('could not be opened'); expect(service.posts).toHaveLength(0);
  await page.evaluate(() => { IDBDatabase.prototype.transaction = window.originalBindingTransaction; });
  await page.getByTestId('binding-activate').click(); await expect(page.getByTestId('binding-status')).toContainText('confirmed active');
  await page.getByTestId('binding-review-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('read-only');
  await page.getByTestId('binding-review').click(); await expect(page.getByTestId('binding-status')).toContainText('status saved'); const proof = (await rows(page))[0].review;
  service.release = { id: 'unrelated', kind: 'remove-member' }; await page.getByTestId('binding-review').click(); await expect(page.getByTestId('binding-status')).toContainText('not confirmed');
  expect((await rows(page))[0].review).toEqual(proof); service.reviewError = true;
  await page.getByTestId('binding-review').click(); await expect(page.getByTestId('binding-status')).toContainText('not confirmed'); expect((await rows(page))[0].view.binding.state).toBe('active');
});

test('lost status update recovers through read-only saved state without another update', async ({ page, context }) => {
  const service = await setupBinding(page, context); await importBinding(page);
  await page.getByTestId('binding-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('Exact draft');
  await page.getByTestId('binding-activate').click(); await expect(page.getByTestId('binding-status')).toContainText('confirmed active');
  await page.getByTestId('binding-review-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('read-only');
  service.released = true;
  await page.getByTestId('binding-review').click(); await expect(page.getByTestId('binding-status')).toContainText('status saved');
  await page.getByTestId('binding-check-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('Nothing has been changed');
  service.loseCheck = true;
  await page.getByTestId('binding-check').click(); await expect(page.getByTestId('binding-status')).toContainText('not confirmed');
  expect((await rows(page))[0].check).toBeTruthy(); expect(service.posts).toHaveLength(2);
  await page.reload(); await page.getByTestId(`binding-select-${bindingSetup.binding}`).click();
  await page.getByTestId('binding-consent').check(); await expect(page.getByTestId('binding-check-connect')).toBeDisabled();
  await page.getByTestId('binding-review-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('read-only');
  expect((await rows(page))[0].check).toBeNull(); expect(service.posts).toHaveLength(2);
  expect(service.connections.at(-1).map(g => g.actions)).toEqual([['hashbin:circle:read']]);
  await expect(page.getByTestId('binding-selected')).toContainText('HashBin saved release are confirmed');
});

test('navigation aborts an in-flight activation and leaves only its durable attempt', async ({ page, context }) => {
  let resume; const service = await setupBinding(page, context, { pause: () => new Promise(resolve => { resume = resolve; }) }); await importBinding(page);
  await page.getByTestId('binding-connect').click(); await expect(page.getByTestId('binding-status')).toContainText('Exact draft');
  await page.getByTestId('binding-activate').click(); await expect.poll(() => service.posts.length).toBe(1);
  await page.getByTestId('back').click(); resume();
  await expect(page.getByRole('heading', { name: 'Hello, Test' })).toBeVisible();
  await expect(page.locator('iframe[title="DBA device approval"]')).toHaveCount(0);
  const saved = (await rows(page))[0]; expect(saved.attempted).toBe(true); expect(saved.view.binding).toBeNull();
  await page.goto('/#/account-circle'); await page.getByTestId(`binding-select-${bindingSetup.binding}`).click();
  await page.getByTestId('binding-consent').check(); await expect(page.getByTestId('binding-activate')).toBeDisabled();
  expect(service.posts).toHaveLength(1);
});
