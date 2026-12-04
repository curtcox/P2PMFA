import { reloadOffline } from './helpers.js';
import { expect, test } from '@playwright/test';

import { gate, setupPublishing as setup } from './publishing-helpers.js';

async function prepare(page) {
  await page.getByTestId('practice-gate').fill(gate);
  await page.getByTestId('practice-prepare').click();
  await expect(page.getByTestId('practice-bytes')).toContainText('P2PMFA PRACTICE ONLY');
  await page.getByTestId('practice-consent').check();
}

test('practice refuses owner alternatives; a lost upload reply survives reload and reconciles without another publish', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: true, lose: true };
  await setup(page, context, service); await prepare(page);
  await page.screenshot({ path: test.info().outputPath('practice-mobile.png'), fullPage: true });
  expect(service.connections).toBe(0); expect(service.posts).toBe(0);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('not confirmed');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('Sign in'); expect(service.posts).toBe(0);
  service.unsafe = false;
  await page.evaluate(async () => {
    const push = await import('/js/push-inbox.js');
    await push.pushTransaction(s => { s.put('alertPush', { id: 'state', enabled: true }); s.put('alertPush', { id: 'old-device', enabled: true }); });
  });
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('not confirmed');
  expect(service.posts).toBe(1);
  expect(await page.evaluate(async () => (await import('/js/push-inbox.js')).pushTransaction(s => [...s.tables.alertPush.values()].some(row => row.enabled)))).toBe(false);
  await expect(page.getByTestId('practice-ledger')).toContainText('Outcome unconfirmed');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('cannot be sent'); expect(service.posts).toBe(1);
  await page.reload();
  await page.getByTestId('practice-consent').check();
  await page.getByTestId('practice-recovery-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('Original account connected');
  await page.getByTestId('practice-reconcile').click();
  await expect(page.getByTestId('practice-ledger')).toContainText('Exact public practice bytes confirmed');
  expect(service.posts).toBe(1); expect(service.connections).toBe(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('practice claims are atomic across tabs and stop suppresses a late successful reply', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false, lose: false };
  let resume; service.pause = () => new Promise(resolve => { resume = resolve; });
  await setup(page, context, service); await prepare(page);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  await page.getByTestId('practice-publish').click();
  await expect.poll(() => service.posts).toBe(1);
  const other = await context.newPage(); await other.goto('/#/practice-publish');
  const denied = await other.evaluate(async gate => {
    const m = await import('/js/practice-storage.js'), row = (await m.listPractices())[0];
    try { await m.claimPractice(row.id, gate, row.revision); return false; } catch { return true; }
  }, gate);
  expect(denied).toBe(true);
  await other.getByTestId('practice-stop').click(); resume();
  await expect(page.getByTestId('practice-status')).toContainText('Sharing is stopped');
  expect((await page.evaluate(async () => (await (await import('/js/practice-storage.js')).listPractices())[0])).state).toBe('unconfirmed');
  expect(service.posts).toBe(1);
  await other.close();
});

test('practice refuses missing, wildcard and substituted CID permissions and requires reconnecting for new bytes', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false, lose: false };
  await setup(page, context, service); await prepare(page);
  for (const resources of [null, ['*'], ['A'.repeat(94)]]) {
    service.resources = resources;
    await page.getByTestId('practice-connect').click();
    await expect(page.getByTestId('practice-status')).toContainText('not confirmed');
    expect(service.posts).toBe(0);
  }
  service.resources = undefined;
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  const before = JSON.parse(await page.getByTestId('practice-grants').inputValue())[0].resources[0];
  await page.getByTestId('practice-prepare').click();
  await expect(page.getByTestId('practice-status')).toContainText('Prepared locally');
  const after = JSON.parse(await page.getByTestId('practice-grants').inputValue())[0].resources[0];
  expect(after).not.toBe(before);
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('Sign in');
  expect(service.posts).toBe(0);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-ledger')).toContainText('Exact public practice bytes confirmed');
  expect(service.posts).toBe(1); expect(service.cid).toBe(after.split('/')[3]);
});

test('operation recovery refuses a changed account and preserves the original saved receipt offline', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false, lose: true };
  await setup(page, context, service); await prepare(page);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-ledger')).toContainText('Outcome unconfirmed');
  await page.reload(); await page.getByTestId('practice-consent').check(); service.account = 'another-account';
  await page.getByTestId('practice-recovery-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('not confirmed');
  expect(service.posts).toBe(1);
  expect(await page.evaluate(async () => (await (await import('/js/practice-storage.js')).listPractices())[0].accountId)).toBe('practice-account');
  service.account = 'practice-account';
  await page.getByTestId('practice-recovery-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('Original account connected');
  await page.getByTestId('practice-reconcile').click();
  await expect(page.getByTestId('practice-ledger')).toContainText('Original publishing charge confirmed: 1 cent.');
  const connections = service.connections;
  await context.setOffline(true); await reloadOffline(page, context);
  await expect(page.getByTestId('practice-ledger')).toContainText('Original publishing charge confirmed: 1 cent.');
  expect(service.posts).toBe(1); expect(service.connections).toBe(connections);
});

test('failed durable account pinning cannot authorize a publish', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false, lose: false };
  await setup(page, context, service); await prepare(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (this.name === 'settings' && key === 'practice-publish' && value.some(row => row.accountId)) throw new Error('Invented account pin failure');
      return put.apply(this, arguments);
    };
  });
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('Invented account pin failure');
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('Sign in');
  expect(service.posts).toBe(0);
});

test('automatic checks refuse weak, pending or unavailable circles and keep the original DBA account', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false };
  await setup(page, context, service); await prepare(page);
  expect(service.policyReads || 0).toBe(0);
  for (const policy of [{ state: 'pending' }, { kind: 'owner' }, { n: 1 }, { min_wait_s: 14 },
    { approval_authority_count: 1 }, { receiving_approver_count: 1 }, { id: 'gate_other123' }]) {
    service.policy = policy;
    await page.getByTestId('practice-connect').click();
    await expect(page.getByTestId('practice-status')).toContainText('circle check was not confirmed');
    expect(service.posts).toBe(0);
  }
  service.policy = {}; service.policyError = true;
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('not confirmed');
  service.policyError = false; service.pendingChange = { status: 'waiting' };
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('circle check was not confirmed');
  service.pendingChange = null;
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-policy')).toContainText('Circle checked by DBA: two required approvers');
  await expect(page.getByTestId('practice-policy')).toContainText('Minimum wait: thirty seconds');
  service.dbaAccount = 'another-circle-owner';
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('original DBA circle account');
  const row = (await page.evaluate(async () => (await (await import('/js/practice-storage.js')).listPractices())[0]));
  expect(row.circlePolicy.account).toBe('circle-owner'); expect(row.state).toBe('prepared');
  expect(service.posts).toBe(0);
});

test('a fresh pre-dispatch check refuses policy changes without marking an upload attempted', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false };
  await setup(page, context, service); await prepare(page);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  for (const policy of [{ policy_version: 4 }, { min_wait_s: 31 }, { receiving_approver_count: 1 }]) {
    service.policy = policy;
    await page.getByTestId('practice-publish').click();
    await expect(page.getByTestId('practice-status')).toContainText('circle check was not confirmed');
    expect(service.posts).toBe(0);
    expect((await page.evaluate(async () => (await (await import('/js/practice-storage.js')).listPractices())[0])).state).toBe('prepared');
  }
  service.policy = {};
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-ledger')).toContainText('Exact public practice bytes confirmed');
  expect(service.posts).toBe(1); expect(service.policyReads).toBe(5);
});

for (const stop of ['sharing', 'gate', 'leave', 'consent', 'hide']) test(`a paused circle check cannot publish after ${stop} changes`, async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false };
  await setup(page, context, service); await prepare(page);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  let resume; service.policyPause = () => new Promise(resolve => { resume = resolve; });
  await page.getByTestId('practice-publish').click();
  await expect.poll(() => !!resume).toBe(true);
  if (stop === 'sharing') await page.getByTestId('practice-stop').click();
  if (stop === 'gate') await page.getByTestId('practice-gate').fill('gate_other123');
  if (stop === 'consent') await page.getByTestId('practice-consent').uncheck();
  if (stop === 'leave') await page.goto('/#/');
  if (stop === 'hide') await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  resume();
  const rows = await page.evaluate(async () => (await import('/js/practice-storage.js')).listPractices());
  expect(rows[0].state).toBe('prepared'); expect(service.posts).toBe(0);
});

test('a failed durable attempt claim prevents the upload after a successful live policy check', async ({ page, context }) => {
  const service = { connections: 0, posts: 0, unsafe: false };
  await setup(page, context, service); await prepare(page);
  await page.getByTestId('practice-connect').click();
  await expect(page.getByTestId('practice-status')).toContainText('DBA permission checked');
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (this.name === 'settings' && key === 'practice-publish' && value.some(row => row.state === 'unconfirmed')) throw new Error('Invented claim failure');
      return put.apply(this, arguments);
    };
  });
  await page.getByTestId('practice-publish').click();
  await expect(page.getByTestId('practice-status')).toContainText('Invented claim failure');
  expect(service.policyReads).toBe(2); expect(service.posts).toBe(0);
});
