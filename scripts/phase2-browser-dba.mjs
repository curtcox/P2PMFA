/** Actual frame enrollment/approval and canonical signed requests; no invented port replies. */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { assertGrants, signInWithDba } from './phase2-browser-signin.mjs';

const saved = (device, pairId) => device.page.evaluate(async pairId =>
  (await import('/js/saved-alerts.js')).listSavedAlerts(pairId), pairId);

export async function verifyDbaBrowsers(harness, sender, receiver, pairId, checkProtection) {
  for (const device of [sender, receiver]) await device.context.setOffline(false);
  const { page } = sender, start = harness.publications.length;
  await page.goto(`/#/p/${pairId}/callback`);
  await page.getByTestId('callback-consent').check();
  assert.equal(await signInWithDba(sender, 'callback'), null, 'The setup approval must still cover sending');
  const { dashboard } = sender;
  assert.equal(harness.publications.length, start, 'Real DBA approval must not send a callback');
  const beforeSend = harness.requests.length;
  await page.getByTestId('callback-send').click();
  await expect(page.getByTestId('callback-status')).toContainText('SubEtha saved the request');
  assert.equal(harness.publications.length, start + 1);
  assert(harness.requests.slice(beforeSend).some(row => row.authentication === 'dba' && row.method === 'POST' && row.status === 200), 'A real frame-signed publication must reach SubEtha');
  await checkProtection();
  await page.reload(); await page.getByTestId('callback-consent').check();
  await page.getByTestId('callback-connect-dba').click();
  await expect(page.getByTestId('callback-status')).toContainText('Connected.');

  const incoming = receiver.page;
  const previous = await saved(receiver, pairId);
  await incoming.goto(`/#/p/${pairId}/receive`);
  const reads = () => harness.requests.filter(row => row.account === receiver.name && row.path.endsWith('/json')).length;
  const beforeRead = reads();
  await incoming.getByTestId('receive-consent').check();
  assert.equal(await signInWithDba(receiver, 'receive'), null, 'The setup approval must still cover receiving');
  assert.equal(reads(), beforeRead, 'Real DBA approval must not check the inbox automatically');
  await incoming.getByTestId('receive-check').click();
  await expect(incoming.getByTestId('receive-status')).toContainText('One new alert was saved');
  const added = (await saved(receiver, pairId)).filter(row => !previous.some(old => old.id === row.id));
  assert.equal(added.length, 1); assert.equal(added[0].read, false);
  await incoming.getByTestId('receive-inbox').click();
  await receiver.context.setOffline(true); await incoming.reload();
  const requests = harness.requests.length;
  await incoming.getByTestId(`inbox-open-${added[0].id}`).click();
  await expect(incoming.getByRole('heading', { name: `Callback request from ${sender.name}`, exact: true })).toBeVisible();
  await expect(incoming.getByTestId('inbox-items')).toContainText(`${sender.name} asks you to call back. Use the number you already had.`);
  assert.equal(harness.requests.length, requests, 'A DBA-delivered callback must open offline without an acknowledgement');

  // The owner uses the real dashboard to revoke the sending device. The next connection must
  // ask for a new approval at once, without offering the revoked credential to SubEtha.
  await dashboard.goto(new URL('/app.html#credentials', dashboard.url()).href);
  await dashboard.getByRole('link', { name: sender.approvalName, exact: true }).click();
  await dashboard.getByRole('button', { name: 'Revoke', exact: true }).click();
  await dashboard.getByRole('button', { name: 'Yes, revoke it', exact: true }).click();
  await expect(dashboard.getByRole('heading', { level: 1 })).toContainText('revoked');
  await page.reload(); await page.getByTestId('callback-consent').check();
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  const revokedName = sender.approvalName, beforeReconnect = harness.requests.length;
  const routes = [[['subetha:subscribe'], `@${receiver.handle}/browser_signed`], [['subetha:publish', 'subetha:subscribe'], `@${sender.handle}/browser_signed`]];
  assertGrants(await signInWithDba(sender, 'callback'), routes);
  // That one approval also reads the other direction, with no second visit to DBA.
  assert.notEqual(sender.approvalName, revokedName, 'A revoked device must need a new visible approval');
  // Connecting reads the account and route with a signed request: SubEtha must accept the new one.
  const signed = harness.requests.slice(beforeReconnect).filter(row => row.authentication === 'dba');
  assert(signed.length && signed.every(row => row.status === 200), 'SubEtha must accept the newly approved device at once');
  await page.goto(`/#/p/${pairId}/receive`); await page.getByTestId('receive-consent').check();
  assert.equal(await signInWithDba(sender, 'receive'), null, 'The new approval must cover receiving too');
  assert.equal(harness.publications.length, start + 1, 'Revoking and reconnecting must never publish');
  await checkProtection();
  assert.deepEqual(harness.failures, []);
  await sender.dashboard.close(); await receiver.dashboard.close();
  console.log('ok actual DBA browser frame: visible consent, local approval page, exact route/action/ten-cent grants, real signed SubEtha callback and receiving on one approval for both saved routes, offline opening, owner dashboard revocation and a new approval to reconnect; DBA action remains pending');
}
