import { reloadOffline } from './helpers.js';
import { expect, test } from '@playwright/test';
import { gate, setupPublishing } from './publishing-helpers.js';

const notes = 'Private response timeline: called the bank on my card.';
const saved = page => page.evaluate(async () => (await import('/js/evidence-publish-storage.js')).listEvidencePublications());
async function files(page) { return page.evaluate(async text => (await import('/js/evidence.js')).sealEvidence(text), notes); }
async function prepare(page, sealed) {
  await page.getByTestId('publish-notes-gate').fill(gate);
  for (const [id, body] of [['file', sealed.bundle], ['key', sealed.keyFile]]) await page.getByTestId(`publish-notes-${id}`).setInputFiles({ name: `${id}.json`, mimeType: 'application/json', buffer: Buffer.from(body) });
  await page.getByTestId('publish-notes-prepare').click();
  await expect(page.getByTestId('publish-notes-status')).toContainText('checked locally');
}
async function connect(page) {
  await page.getByTestId('publish-notes-consent').check();
  await page.getByTestId('publish-notes-connect').click();
  await expect(page.getByTestId('publish-notes-status')).toContainText('Account and current circle checked');
}
const service = () => ({ connections: 0, posts: 0, unsafe: false, lose: false });

test('encrypted publication keeps keys local and recovers a lost reply with a read-only grant after reload', async ({ page, context }) => {
  const provider = service(); provider.lose = true;
  await setupPublishing(page, context, provider, { purpose: 'evidence' });
  const sealed = await files(page);
  await prepare(page, sealed);
  expect(provider.connections).toBe(0); expect(provider.posts).toBe(0);
  await expect(page.getByTestId('publish-notes-file')).toHaveValue('');
  await expect(page.getByTestId('publish-notes-key')).toHaveValue('');
  const key = JSON.parse(sealed.keyFile).key;
  expect(JSON.stringify(await saved(page))).not.toContain(key);
  expect(JSON.stringify(await saved(page))).not.toContain(notes);
  await connect(page); await page.getByTestId('publish-notes-publish').click();
  await expect(page.getByTestId('publish-notes-ledger')).toContainText('Unconfirmed');
  expect(provider.posts).toBe(1); expect(provider.body).toBe(sealed.bundle);
  expect(provider.body).not.toContain(key); expect(provider.body).not.toContain(notes);
  await expect(page.getByTestId('publish-notes-publish')).toBeDisabled();
  expect(provider.posts).toBe(1);
  for (const [id, body] of [['file', sealed.bundle], ['key', sealed.keyFile]]) await page.getByTestId(`publish-notes-${id}`).setInputFiles({ name: `${id}.json`, mimeType: 'application/json', buffer: Buffer.from(body) });
  await page.getByTestId('publish-notes-prepare').click();
  await expect(page.getByTestId('publish-notes-status')).toContainText('already has an unconfirmed request');
  expect(await saved(page)).toHaveLength(1); expect(provider.posts).toBe(1);
  await page.reload(); await page.getByTestId('publish-notes-consent').check();
  provider.pendingChange = { id: 'pending-weakening' };
  const policyReads = provider.policyReads;
  provider.widenRecovery = true;
  await page.getByTestId('publish-notes-recovery-connect').click();
  await expect(page.getByTestId('publish-notes-status')).toContainText('not confirmed');
  provider.widenRecovery = false;
  await page.getByTestId('publish-notes-recovery-connect').click();
  await expect(page.getByTestId('publish-notes-status')).toContainText('read-only recovery');
  expect(provider.requestedGrants).toHaveLength(1);
  expect(provider.requestedGrants[0].actions).toEqual(['hashbin:uploads:read']);
  expect(provider.policyReads).toBe(policyReads);
  await page.getByTestId('publish-notes-reconcile').click();
  await expect(page.getByTestId('publish-notes-ledger')).toContainText('Exact encrypted bytes and original publishing charge confirmed');
  expect(provider.posts).toBe(1);
  const [row] = await saved(page);
  await expect(page.getByTestId('publish-notes-address')).toHaveAttribute('href', `https://256t.us/${row.cid}`);
  const opened = await page.evaluate(async ({ body, keyFile }) => (await import('/js/evidence.js')).openEvidence(body, keyFile), { body: provider.body, keyFile: sealed.keyFile });
  expect(opened).toBe(notes);
  expect(JSON.stringify(row)).not.toContain(key);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('evidence-publish-mobile.png'), fullPage: true });
  await page.evaluate(() => navigator.serviceWorker.ready);
  const connections = provider.connections;
  await context.setOffline(true); await reloadOffline(page, context);
  await expect(page.getByTestId('publish-notes-ledger')).toContainText('Original publishing charge: one cent');
  expect(provider.connections).toBe(connections); expect(provider.posts).toBe(1);
});

test('two tabs reserve one ciphertext intent and a cross-tab stop suppresses a late paid receipt', async ({ page, context }) => {
  const provider = service(); let release; provider.pause = () => new Promise(resolve => { release = resolve; });
  await setupPublishing(page, context, provider, { purpose: 'evidence' });
  const sealed = await files(page); await prepare(page, sealed); await connect(page);
  const other = await context.newPage(); await other.goto('/#/evidence/publish');
  await prepare(other, sealed); await connect(other);
  expect(await saved(page)).toHaveLength(1);
  await Promise.all([page, other].map(tab => tab.getByTestId('publish-notes-publish').click()));
  await expect.poll(() => provider.posts).toBe(1);
  const stop = await context.newPage(); await stop.goto('/#/disclosures'); await stop.getByTestId('sharing-stop').click();
  release();
  for (const tab of [page, other]) await expect(tab.getByTestId('publish-notes-status')).toContainText('Sharing is stopped');
  expect((await saved(page))[0].state).toBe('unconfirmed'); expect(provider.posts).toBe(1);
  await other.close(); await stop.close();
});

test('wrong keys, key files, longer files, owner alternatives and changed circles cannot publish', async ({ page, context }) => {
  const provider = service();
  await setupPublishing(page, context, provider, { purpose: 'evidence' });
  const sealed = await files(page), wrong = await files(page);
  await page.getByTestId('publish-notes-gate').fill(gate);
  for (const [body, openingKey] of [[sealed.bundle, wrong.keyFile], [sealed.keyFile, sealed.keyFile], ['x'.repeat(17000), sealed.keyFile]]) {
    for (const [id, value] of [['file', body], ['key', openingKey]]) await page.getByTestId(`publish-notes-${id}`).setInputFiles({ name: `${id}.json`, mimeType: 'application/json', buffer: Buffer.from(value) });
    await page.getByTestId('publish-notes-prepare').click();
    await expect(page.getByTestId('publish-notes-prepare')).toBeEnabled();
    await expect(page.getByTestId('publish-notes-status')).not.toHaveText('Off. No file has been sent.');
    expect(await saved(page)).toHaveLength(0);
  }
  expect(provider.connections).toBe(0); expect(provider.posts).toBe(0);
  await prepare(page, sealed); provider.unsafe = true;
  await page.getByTestId('publish-notes-consent').check(); await page.getByTestId('publish-notes-connect').click();
  await expect(page.getByTestId('publish-notes-status')).toContainText('not confirmed');
  provider.unsafe = false; await connect(page);
  provider.pendingChange = { id: 'weakening' };
  await page.getByTestId('publish-notes-publish').click();
  await expect(page.getByTestId('publish-notes-status')).toContainText('circle check was not confirmed');
  expect(provider.posts).toBe(0); expect((await saved(page))[0].state).toBe('prepared');
});

test('original account pins and a failed durable dispatch claim prevent publication', async ({ page, context }) => {
  const provider = service(); await setupPublishing(page, context, provider, { purpose: 'evidence' });
  await prepare(page, await files(page)); await connect(page);
  const [original] = await saved(page);
  provider.dbaAccount = 'other-circle-account';
  await page.getByTestId('publish-notes-connect').click();
  await expect(page.getByTestId('publish-notes-status')).toContainText('original DBA circle account');
  provider.dbaAccount = undefined; provider.account = 'other-hashbin-account';
  await page.getByTestId('publish-notes-connect').click();
  await expect(page.getByTestId('publish-notes-status')).toContainText('not confirmed');
  expect((await saved(page))[0].accountId).toBe(original.accountId);
  provider.account = undefined; await connect(page);
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (key === 'evidence-publish' && value.some(row => row.state === 'unconfirmed')) throw new DOMException('Invented failed claim', 'QuotaExceededError');
      return original.call(this, value, key);
    };
  });
  await page.getByTestId('publish-notes-publish').click();
  await expect(page.getByTestId('publish-notes-status')).toContainText('failed claim');
  expect(provider.posts).toBe(0); expect((await saved(page))[0].state).toBe('prepared');
});

for (const interruption of ['navigation', 'hide']) test(`${interruption} during local opening prevents a late publishing record`, async ({ page, context }) => {
  const provider = service(); await setupPublishing(page, context, provider, { purpose: 'evidence' });
  const sealed = await files(page);
  await page.getByTestId('publish-notes-gate').fill(gate);
  for (const [id, body] of [['file', sealed.bundle], ['key', sealed.keyFile]]) await page.getByTestId(`publish-notes-${id}`).setInputFiles({ name: `${id}.json`, mimeType: 'application/json', buffer: Buffer.from(body) });
  await page.evaluate(() => {
    const original = crypto.subtle.decrypt.bind(crypto.subtle);
    crypto.subtle.decrypt = async (...args) => { const bytes = await original(...args); window.openingStarted = true; await new Promise(resolve => { window.releaseOpening = resolve; }); return bytes; };
  });
  await page.getByTestId('publish-notes-prepare').click();
  await expect.poll(() => page.evaluate(() => window.openingStarted)).toBe(true);
  if (interruption === 'navigation') await page.getByTestId('back').click();
  else await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.evaluate(() => window.releaseOpening());
  await expect.poll(async () => (await saved(page)).length).toBe(0);
  expect(provider.posts).toBe(0); expect(provider.connections).toBe(0);
});
