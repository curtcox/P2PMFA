/** Actual frame enrollment/approval and canonical signed requests; no invented port replies. */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

const saved = (device, pairId) => device.page.evaluate(async pairId =>
  (await import('/js/saved-alerts.js')).listSavedAlerts(pairId), pairId);

async function approveDevice(device, prefix, account, topic, actions, name) {
  const { page } = device;
  await page.getByTestId(`${prefix}-consent`).check();
  await page.getByTestId(`${prefix}-connect-dba`).click();
  const frame = page.frameLocator('iframe[title="DBA device approval"]');
  await expect(frame.getByRole('heading', { name: 'Connect to devicebasedauth.org?' })).toBeVisible();
  const popupEvent = device.context.waitForEvent('page');
  await frame.getByRole('button', { name: 'Review on devicebasedauth.org…', exact: true }).click();
  const popup = await popupEvent;
  await popup.getByLabel('Local account name').fill(account);
  await popup.getByRole('button', { name: 'Use local account', exact: true }).click();
  await expect(popup.locator('#requested-by')).toContainText(new URL(page.url()).origin);
  await expect(popup.locator('#price')).not.toBeEmpty();
  const grants = await popup.locator('textarea[name="grants"]').inputValue().then(JSON.parse);
  assert.deepEqual(grants, [{ actions, resources: [topic], limits: { spend_usd_per_month: 0.10 } }], 'The real approval must retain the exact route, actions and budget');
  await popup.getByLabel('Device name').fill(name);
  await popup.getByRole('button', { name: /^Approve for/ }).click();
  await expect(popup.getByRole('heading', { name: 'Approved', exact: true })).toBeVisible();
  await expect(page.getByTestId(`${prefix}-status`)).toContainText('Connected.', { timeout: 20000 });
  await expect(page.getByTestId(`${prefix}-token`)).toHaveValue('');
  return popup;
}

export async function verifyDbaBrowsers(harness, sender, receiver, pairId, checkProtection) {
  for (const device of [sender, receiver]) await device.context.setOffline(false);
  const { page } = sender, topic = `@${sender.handle}/browser_signed`, start = harness.publications.length;
  await page.goto(`/#/p/${pairId}/callback`);
  const owner = sender.handle === 'phase2bob' ? 'phase2-bob' : 'phase2-owner';
  const dashboard = await approveDevice(sender, 'callback', owner, topic,
    ['subetha:publish', 'subetha:subscribe'], 'P2PMFA browser callback sender');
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
  const receiverDashboard = await approveDevice(receiver, 'receive', owner === 'phase2-bob' ? 'phase2-owner' : 'phase2-bob',
    topic, ['subetha:subscribe'], 'P2PMFA browser callback receiver');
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

  // The owner uses the real dashboard to revoke the sending device. The saved frame
  // credential must fail the next connection, without asking for or exposing a token.
  await dashboard.goto(new URL('/app.html#credentials', dashboard.url()).href);
  await dashboard.getByRole('link', { name: 'P2PMFA browser callback sender', exact: true }).click();
  const statusUri = await dashboard.locator('#decoded-payload').evaluate(element => JSON.parse(element.textContent).status.status_list.uri);
  const statusUrl = new URL(statusUri);
  assert(statusUrl.protocol === 'http:' && statusUrl.hostname === 'localhost' && statusUrl.origin === new URL(dashboard.url()).origin &&
    /^\/status\/v1\/lists\/\d+$/.test(statusUrl.pathname) && !statusUrl.search && !statusUrl.hash);
  const readStatus = async () => {
    const response = await fetch(statusUri, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 200, 'The local public status list must be available');
    return response.text();
  };
  const originalStatus = await readStatus();
  await dashboard.getByRole('button', { name: 'Revoke', exact: true }).click();
  await dashboard.getByRole('button', { name: 'Yes, revoke it', exact: true }).click();
  await expect(dashboard.getByRole('heading', { level: 1 })).toContainText('revoked');
  // The issuer publishes status lists after a real alarm. Wait for its new public
  // bytes before reconnecting; this does not bypass the service's signature check.
  await expect.poll(async () => (await readStatus()) !== originalStatus, { timeout: 15000 }).toBe(true);
  sender.faults.expectRevoked = true;
  const beforeRevokeCheck = harness.requests.length;
  await page.reload(); await page.getByTestId('callback-consent').check();
  await page.getByTestId('callback-connect-dba').click();
  await expect.poll(() => harness.requests.slice(beforeRevokeCheck).some(row => row.authentication === 'dba' && row.status === 401 && row.code?.split('/').includes('revoked'))).toBe(true);
  await expect(page.getByTestId('callback-status')).toContainText('not confirmed');
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  sender.faults.expectRevoked = false;
  assert.equal(harness.publications.length, start + 1, 'Revocation and failed reconnect must never publish');
  await checkProtection();
  assert.deepEqual(harness.failures, []);
  await dashboard.close(); await receiverDashboard.close();
  console.log('ok actual DBA browser frame: visible consent, local approval page, exact route/action/ten-cent grants, real signed SubEtha callback and subscribe-only receiving, offline opening, owner dashboard revocation and refused reconnect; DBA action remains pending');
}
