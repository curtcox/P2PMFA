/** Real file export, exact owner approval, server circle/wait and read-only recovery. */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { until } from './phase2-api.mjs';
import { routeEvidenceBrowser } from './phase2-browser-evidence-route.mjs';
import { operationResource } from '../app/js/providers/hashbin-operation.js';
import { circlePracticeApproval, circlePracticeGrants } from '../app/js/providers/circle-policy.js';
import { evidenceRecoveryGrants } from '../app/js/providers/evidence-permissions.js';
import { audience } from '../app/js/services.js';

const saved = page => page.evaluate(async () => (await import('/js/evidence-publish-storage.js')).listEvidencePublications());
async function downloadText(page, id) {
  const event = page.waitForEvent('download'); await page.getByTestId(id).click();
  const stream = await (await event).createReadStream(); assert(stream);
  const chunks = []; let size = 0;
  for await (const chunk of stream) { size += chunk.length; assert(size <= 16384); chunks.push(chunk); }
  return Buffer.concat(chunks).toString('utf8');
}
async function approve(device, intent, recovery = false) {
  const { page, context } = device;
  await page.getByTestId('publish-notes-consent').check();
  await page.getByTestId(recovery ? 'publish-notes-recovery-connect' : 'publish-notes-connect').click();
  const frame = page.frameLocator('iframe[title="DBA device approval"]');
  await expect(frame.getByRole('heading', { name: `Connect to ${audience('dba')}?` })).toBeVisible();
  const event = context.waitForEvent('page');
  await frame.getByRole('button', { name: `Review on ${audience('dba')}…`, exact: true }).click();
  const popup = await event;
  await expect(popup.getByLabel('Device name')).toBeVisible();
  await expect(popup.locator('#requested-by')).toContainText(new URL(page.url()).origin);
  await expect(popup.locator('#price')).not.toBeEmpty();
  const requested = recovery ? evidenceRecoveryGrants(intent).map(({ audience: _a, ...g }) => g) : circlePracticeGrants(intent).map(({ audience: _a, ...g }) => g);
  assert.deepEqual(JSON.parse(await popup.locator('textarea[name="grants"]').inputValue()), requested);
  if (!recovery) {
    await popup.getByText('Edit the grants (narrow them, add limits)', { exact: true }).click();
    const shown = JSON.parse(await page.getByTestId('publish-notes-grants').inputValue());
    assert.deepEqual(shown, circlePracticeApproval(intent));
    await popup.locator('textarea[name="grants"]').fill(JSON.stringify(shown));
  }
  await popup.getByLabel('Device name').fill(recovery ? 'Encrypted receipt review only' : 'Exact encrypted-note publication');
  await popup.getByRole('button', { name: /^Approve for/ }).click();
  await expect(popup.getByRole('heading', { name: 'Approved', exact: true })).toBeVisible();
  await expect(page.getByTestId('publish-notes-status')).toContainText(recovery ? 'Original account connected for read-only recovery' : 'Account and current circle checked', { timeout: 20000 });
  await popup.close();
}

export async function verifyEvidencePublishingBrowser({ sites, harness, device, setup, api, own, helpers }) {
  const { page, context } = device, text = `Invented private timeline ${crypto.randomUUID()}: called the bank on my card.`;
  let transport;
  const before = harness.requests.length, dbaBefore = harness.dbaRequests.length;
  await context.setOffline(false); await page.goto('/#/response');
  await page.getByTestId('response-start').click(); await page.getByTestId('response-note').fill(text); await page.getByTestId('response-save').click();
  await expect(page.getByTestId('response-timeline')).toContainText(text);
  await page.getByTestId('response-encrypted').click(); await page.getByTestId('evidence-make').click();
  const body = await downloadText(page, 'evidence-download'), keyFile = await downloadText(page, 'evidence-key-download'), key = JSON.parse(keyFile).key;
  const leaks = [];
  const observe = request => { const value = request.url() + JSON.stringify(request.headers()) + (request.postData() || ''); if (value.includes(key) || value.includes(text)) leaks.push('private note/key request'); };
  context.on('request', observe);
  try {
    await page.getByTestId('evidence-publish-link').click(); await page.getByTestId('publish-notes-gate').fill(setup.gate);
    for (const [id, buffer] of [['file', body], ['key', keyFile]]) await page.getByTestId(`publish-notes-${id}`).setInputFiles({ name: id + '.json', mimeType: 'application/json', buffer: Buffer.from(buffer) });
    await page.getByTestId('publish-notes-prepare').click(); await expect(page.getByTestId('publish-notes-status')).toContainText('checked locally');
    for (const id of ['file', 'key']) await expect(page.getByTestId(`publish-notes-${id}`)).toHaveValue('');
    const [intent] = await saved(page); assert.equal(intent.body, body); assert(!JSON.stringify(intent).includes(key)); assert(!JSON.stringify(intent).includes(text));
    assert.equal(harness.requests.length, before, 'Export and local preparation must send no provider request');
    assert.equal(harness.dbaRequests.length, dbaBefore);
    transport = await routeEvidenceBrowser(context, sites, new URL(page.url()).origin, intent, setup.account_id);
    const snapshot = async () => ({ balance: (await own('hashbin', '/api/balance')).balance_cents, count: (await own('hashbin', '/api/user/uploads')).total_count });
    const initial = await snapshot();
    await approve(device, intent);
    assert(!transport.requests.some(r => r.method === 'POST'), 'Connecting must not publish');
    await page.getByTestId('publish-notes-publish').click();
    const pending = await until(async () => transport.requests.find(r => r.pending)?.pending, Boolean, 'actual browser publishing gate');
    await own('dba', `/api/v1/gate-requests/${pending.id}/answer`, { method: 'POST', expected: 403, body: { gate: setup.gate, decision: 'allow' } });
    assert.deepEqual(await snapshot(), initial);
    await own('hashbin', `/api/content/${intent.cid}`, { expected: 404 });
    let deadline = 0;
    for (const account of helpers) {
      const inbox = await until(() => api('dba', '/api/v1/group-invites', { auth: `LocalDev ${account}` }), r => r.items.some(item => item.resource === operationResource(intent)), 'encrypted-note exact approval');
      const item = inbox.items.find(item => item.resource === operationResource(intent));
      deadline = Math.max(deadline, item.not_before);
      assert.equal(item.audience, audience('hashbin')); assert.equal(item.action, 'hashbin:content:write');
      await api('dba', `/api/v1/group-invites/${item.id}/answer`, { method: 'POST', auth: `LocalDev ${account}`, body: { decision: 'allow' } });
      assert(Date.now() < deadline, 'The browser test must approve before the minimum wait expires');
      assert.deepEqual(await snapshot(), initial, 'Quorum must not skip the server wait');
    }
    await expect.poll(() => transport.lost, { timeout: 40000 }).toBe(1);
    assert(Date.now() >= deadline);
    await expect(page.getByTestId('publish-notes-ledger')).toContainText('Unconfirmed');
    const after = await snapshot(); assert.equal(initial.balance - after.balance, transport.receipt.operation.receipt.cost_cents); assert.equal(after.count, initial.count + 1);
    await page.reload(); await expect(page.getByTestId('publish-notes-ledger')).toContainText('Unconfirmed');
    await expect(page.getByTestId('publish-notes-publish')).toBeDisabled();
    const posts = transport.requests.filter(r => r.method === 'POST').length;
    await approve(device, intent, true);
    await page.getByTestId('publish-notes-reconcile').click();
    await expect(page.getByTestId('publish-notes-ledger')).toContainText('Exact encrypted bytes and original publishing charge confirmed');
    assert.equal(transport.requests.filter(r => r.method === 'POST').length, posts, 'Read-only recovery must not upload again');
    assert.deepEqual(await snapshot(), after); assert.equal(transport.downloaded.toString('utf8'), body);
    assert(!JSON.stringify(await saved(page)).includes(key)); assert.deepEqual(leaks, []); assert.deepEqual(transport.failures, []);
    await page.getByTestId('publish-notes-stop').click(); await context.setOffline(true); await page.reload();
    await expect(page.getByTestId('publish-notes-ledger')).toContainText('Original publishing charge:');
    const reads = transport.requests.length;
    await page.goto('/#/evidence');
    for (const [id, value] of [['bundle', transport.downloaded], ['key', Buffer.from(keyFile)]]) await page.getByTestId(`evidence-${id}`).setInputFiles({ name: id + '.json', mimeType: 'application/json', buffer: value });
    await page.getByTestId('evidence-open').click(); await expect(page.getByTestId('evidence-plaintext')).toContainText(text);
    assert.equal(transport.requests.length, reads); assert.deepEqual(leaks, []);
    console.log('ok real encrypted-note screen: visible two-file export, exact narrowed frame approval on a bound account, server quorum/wait, one paid upload with lost reply, fresh read-only recovery, ciphertext-only requests/ledger and offline proof/opening');
  } catch (error) {
    console.error('Encrypted-note screen status:', await page.getByTestId('publish-notes-status').textContent().catch(() => 'unavailable'));
    console.error('Encrypted-note transport:', transport?.requests.map(({ pending, ...row }) => ({ ...row, ...(pending ? { pending: true } : {}) })), transport?.failures);
    throw error;
  } finally { context.off('request', observe); }
}
