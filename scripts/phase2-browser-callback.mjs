/** Short callback, real storage, lost success, separate receiving and local-only opening. */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { receiveSavedBrowser } from './phase2-browser-fixture.mjs';
import { signInWithDba } from './phase2-browser-signin.mjs';

async function connectCallback(device, page = device.page) {
  await page.getByTestId('callback-consent').check();
  // Share the approval record with the device whichever of its tabs signs in.
  const tab = Object.create(device, { page: { value: page } });
  const grants = await signInWithDba(tab, 'callback', 'Connected. No callback');
  if (grants) Object.assign(device, { approvals: tab.approvals, approvalName: tab.approvalName, dashboard: tab.dashboard });
  return grants;
}

const saved = (device, pairId) => device.page.evaluate(async pairId =>
  (await import('/js/saved-alerts.js')).listSavedAlerts(pairId), pairId);

export async function verifyCallbackBrowsers(harness, sender, receiver, pairId, checkProtection) {
  const { page } = sender, start = harness.publications.length;
  for (const device of [sender, receiver]) await device.context.setOffline(false);
  const before = await saved(receiver, pairId), requests = harness.requests.length;
  await page.goto('/#/slow-down');
  await page.getByTestId(`slow-down-callback-${pairId}`).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Ask ${receiver.name} to call back`);
  assert.equal(harness.requests.length, requests, 'Opening the short callback page must send nothing');
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  await connectCallback(sender);
  const other = await sender.context.newPage();
  try {
    await other.goto(`/#/p/${pairId}/callback`); assert.equal(await connectCallback(sender, other), null, 'A second tab must reuse the same exact approval');
    assert.equal(harness.publications.length, start, 'Connecting both tabs must not send a callback');
    const lost = sender.faults.lostReplies;
    sender.faults.loseNextPublish = true;
    await Promise.all([page, other].map(tab => tab.getByTestId('callback-send').click()));
    await expect.poll(() => sender.faults.lostReplies).toBe(lost + 1);
    for (const tab of [page, other]) {
      // Reload also proves that no tab-only connection or in-memory intent is needed to
      // preserve the uncertain dispatch. Neither tab is allowed to retry it.
      await tab.reload();
      await expect(tab.getByTestId('callback-saved')).toContainText('may have arrived');
      await expect(tab.getByTestId('callback-send')).toBeDisabled();
    }
    assert.equal(harness.publications.length, start + 1, 'Concurrent tabs must dispatch one real callback');
  } finally { await other.close(); }
  await checkProtection();
  await connectCallback(sender);
  await expect(page.getByTestId('callback-send')).toBeDisabled();
  const recoveryRequests = harness.requests.length;
  await page.getByTestId('callback-check').click();
  const publication = harness.publications.at(-1);
  assert.equal(publication.account, sender.name);
  await expect(page.getByTestId('callback-receipt')).toHaveText(`Service receipt: ${publication.body.id}`);
  await expect(page.getByTestId('callback-saved')).toContainText('does not prove');
  assert(harness.requests.slice(recoveryRequests).some(request => request.account === sender.name &&
    request.method === 'GET' && request.path.endsWith('/json')), 'Recovery must independently read the actual stored message');
  assert.equal(harness.publications.length, start + 1, 'Exact receipt recovery must never resend');

  await receiveSavedBrowser(receiver, pairId);
  const added = (await saved(receiver, pairId)).filter(row => !before.some(old => old.id === row.id));
  assert.equal(added.length, 1, 'The paired receiver must save exactly one new callback');
  assert.equal(added[0].read, false, 'Checking the service must not mark the callback read');
  const id = added[0].id, incoming = receiver.page;
  await incoming.getByTestId('receive-inbox').click();
  const localRequests = harness.requests.length;
  await receiver.context.setOffline(true); await incoming.reload();
  await expect(incoming.getByTestId(`inbox-open-${id}`)).toBeVisible();
  await expect(incoming.getByTestId('inbox-items')).not.toContainText(`${sender.name} asks you to call back`);
  await incoming.getByTestId(`inbox-open-${id}`).click();
  await expect(incoming.getByRole('heading', { name: `Callback request from ${sender.name}`, exact: true })).toBeVisible();
  await expect(incoming.getByTestId('inbox-items')).toContainText(`${sender.name} asks you to call back. Use the number you already had.`);
  assert.equal((await saved(receiver, pairId)).find(row => row.id === id).read, true);
  assert(await incoming.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Callback inbox overflows a phone viewport');
  await incoming.getByTestId(`inbox-dismiss-${id}`).click();
  await expect(incoming.getByTestId('inbox-status')).toContainText('Dismissed here. Nothing was sent.');
  await expect(incoming.getByTestId(`inbox-dismiss-${id}`)).toHaveCount(0);
  await incoming.reload();
  await expect(incoming.getByTestId(`inbox-open-${id}`)).toHaveCount(0);
  assert.equal(harness.requests.length, localRequests, 'Offline opening, read marks and dismissal must send nothing');
  assert(!(await saved(receiver, pairId)).some(row => row.id === id));
  await receiver.context.setOffline(false);
  await receiveSavedBrowser(receiver, pairId, { expectNew: false });
  assert(!(await saved(receiver, pairId)).some(row => row.id === id), 'A dismissed callback must not return on replay');
  await checkProtection();

  const offlineRequests = harness.requests.length;
  await sender.context.setOffline(true); await page.reload();
  await expect(page.getByTestId('callback-receipt')).toHaveText(`Service receipt: ${publication.body.id}`);
  await expect(page.getByTestId('callback-saved')).toContainText('does not prove');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Callback page overflows a phone viewport');
  assert.equal(harness.requests.length, offlineRequests, 'Saved callback receipts must open offline without reconnecting');
  assert.equal(harness.publications.length, start + 1, 'Receiving, opening and dismissal must never acknowledge or publish');
  assert.deepEqual(harness.failures, []);
  console.log('ok actual Chromium callback flow: two tabs dispatch once, lost success recovers after reload by exact readback, paired receiving saves unread, offline opening/dismissal sends nothing, replay cannot restore dismissal; DBA approval remains pending');
}
