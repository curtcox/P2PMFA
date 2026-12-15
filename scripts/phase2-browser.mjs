/** Two independent durable app stores through actual local service receipts, never production. */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { pairByText, words } from '../tests/e2e/helpers.js';
import { openBrowserCheckpoint, verifyBrowserDirection, connectSignedBrowser, receiveSignedBrowser } from './phase2-browser-fixture.mjs';
import { signInWithDba } from './phase2-browser-signin.mjs';
import { verifyCallbackBrowsers } from './phase2-browser-callback.mjs';
import { verifyDbaBrowsers } from './phase2-browser-dba.mjs';

export async function verifySignedBrowsers(sites, { api, sender, receiver, checkProtection, ownCleanup }) {
  const harness = await openBrowserCheckpoint(sites, ownCleanup);
  try {
    const accounts = [{ ...sender, handle: 'phase2owner' }, { ...receiver, handle: 'phase2bob' }];
    const topics = accounts.map(account => `@${account.handle}/browser_signed`);
    for (let i = 0; i < accounts.length; i++) {
      await api('subetha', `/v1/topics/${encodeURIComponent(topics[i])}`, { method: 'PUT', auth: `Bearer ${accounts[i].token}`, expected: 201,
        body: { policy: { public_read: false, allowed_readers: [accounts[1 - i].account_id], allow_transports: ['poll'], retention_s: 600, max_cost_per_message_micros: 10000 } } });
    }
    const a = await harness.device('Pat', accounts[0]), b = await harness.device('Sam', accounts[1]);
    await pairByText(a.page, b.page);
    await expect(a.page.getByTestId('pair-title')).toHaveText('Sam');
    await expect(b.page.getByTestId('pair-title')).toHaveText('Pat');
    const pairId = new URL(a.page.url()).hash.split('/')[2];
    assert.equal(new URL(b.page.url()).hash.split('/')[2], pairId);
    await a.page.getByTestId('go-mine').click(); await b.page.getByTestId('go-check').click();
    assert.deepEqual(await words(a.page, 'my-words'), await words(b.page, 'expected-words'));
    // Independent signing keys are exchanged through the visible comparison ceremony.
    for (const device of [a, b]) {
      await device.page.goto(`/#/p/${pairId}/presence-setup`);
      await device.page.getByTestId('presence-start').click();
      await expect(device.page.getByTestId('presence-own')).not.toHaveValue('');
    }
    const offers = await Promise.all([a, b].map(device => device.page.getByTestId('presence-own').inputValue()));
    for (const [i, device] of [a, b].entries()) {
      await device.page.getByTestId('presence-peer').fill(offers[1 - i]); await device.page.getByTestId('presence-compare').click();
      await expect(device.page.getByTestId('presence-words')).toBeVisible();
    }
    assert.deepEqual(await words(a.page, 'presence-words'), await words(b.page, 'presence-words'));
    for (const device of [a, b]) {
      await device.page.getByTestId('presence-agreed').check(); await device.page.getByTestId('presence-save').click();
      await expect(device.page.getByTestId('presence-comparison')).toContainText('Signing keys saved');
      await device.context.setOffline(false);
    }
    await verifyBrowserDirection(a, b, pairId, topics[0]);
    await verifyBrowserDirection(b, a, pairId, topics[1]);
    assert.equal(harness.publications.length, 2, 'Each route must have one real encrypted practice');
    // Setup allowed a dollar a month on both of this person's routes. DBA reuses that approval for
    // every short page, in either direction, instead of asking, and charging, the person again.
    await b.page.goto(`/#/p/${pairId}/signed-check`);
    await b.page.getByText('Connect my account to ask or answer', { exact: true }).click();
    await b.page.getByTestId('signed-consent').check();
    assert.equal(await signInWithDba(b, 'signed'), null, 'A saved approval that covers the route must be reused');
    assert.equal(harness.publications.length, 2, 'Reusing an approval must not publish');
    const list = device => device.page.getByTestId('presence-list');
    const opened = harness.requests.length;
    await a.page.goto(`/#/p/${pairId}/signed-check`); await expect(list(a)).toContainText('There are no signed checks');
    assert.equal(harness.requests.length, opened, 'Opening the signed-check page must not connect or poll');
    await connectSignedBrowser(a, pairId);
    assert.equal(harness.publications.length, 2, 'Connecting must not publish a signed question');
    await a.page.getByTestId('presence-ask').click();
    await expect(list(a)).toContainText('Your question: stored by SubEtha');
    await expect(list(a)).toContainText('Waiting for their signed answer');
    await expect(a.page.getByTestId('presence-ask')).toBeDisabled();
    await checkProtection();

    await receiveSignedBrowser(b, pairId); await expect(list(b)).toContainText('PRACTICE. They ask about money');
    await connectSignedBrowser(b, pairId); b.faults.loseNextPublish = true;
    await b.page.getByTestId('presence-yes').click();
    await expect(list(b)).toContainText('Your Yes answer: send unconfirmed');
    await b.page.reload();
    await expect(list(b)).toContainText('Your Yes answer: send unconfirmed');
    await connectSignedBrowser(b, pairId);
    await receiveSignedBrowser(a, pairId);
    await expect(list(a)).toContainText('Yes: the paired device signed this answer');
    await expect(list(a)).toContainText('This does not approve a protected action.');
    await checkProtection();

    // A later signed correction must warn both local ends and supersede the earlier Yes.
    b.faults.loseNextPublish = true;
    await b.page.getByTestId('presence-not-me').click();
    await expect(list(b)).toContainText('Your not-me answer: send unconfirmed');
    await expect(list(b)).toContainText('You chose That was not me.');
    await b.page.reload();
    await expect(list(b)).toContainText('Your not-me answer: send unconfirmed');
    await connectSignedBrowser(b, pairId);
    const receiptIds = await b.page.locator('[data-testid^="presence-receipt-"]').evaluateAll(elements => elements.map(el => el.dataset.testid));
    assert.equal(receiptIds.length, 2, 'Each uncertain answer needs its own exact receipt check');
    const sent = harness.publications.length;
    for (const id of receiptIds) {
      await b.page.getByTestId(id).click(); await expect(b.page.getByTestId(id)).toHaveCount(0);
      await expect(list(b)).toContainText('You chose That was not me.');
    }
    await expect(list(b)).toContainText('Your Yes answer: stored by SubEtha');
    await expect(list(b)).toContainText('Your not-me answer: stored by SubEtha');
    assert.equal(b.faults.lostReplies, 2, 'Both real accepted answer replies must have been deliberately lost');
    assert.equal(harness.publications.length, sent, 'Read-only receipt checks must not publish again');
    await receiveSignedBrowser(a, pairId);
    await expect(list(a)).toContainText('They answered That was not me. Slow down and use another way.');
    await checkProtection();
    const inboxSize = device => device.page.evaluate(async pairId => (await (await import('/js/saved-alerts.js')).listSavedAlerts(pairId)).length, pairId);
    const beforeReplay = await inboxSize(a);
    await receiveSignedBrowser(a, pairId, { expectNew: false });
    await expect(list(a)).toContainText('They answered That was not me. Slow down and use another way.');
    assert.equal(await inboxSize(a), beforeReplay, 'Repeated real inbox reads must not create duplicate saved alerts');
    assert.equal(harness.publications.length, 5, 'Two practices, one question, one Yes and one correction must be the only publications');
    assert.deepEqual(harness.failures, []);
    for (const device of [a, b]) {
      const count = harness.requests.length;
      await device.context.setOffline(true); await device.page.reload();
      await expect(list(device)).toContainText('That was not me.');
      await expect(device.page.getByTestId('presence-yes')).toHaveCount(0);
      assert.equal(harness.requests.length, count, 'Offline saved answers must not contact a provider');
      assert(await device.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Signed-check page overflows a phone viewport');
    }
    console.log('ok actual Chromium app stores: offline pairing/signing comparison, two-way consented SubEtha practices, signed question/Yes/not-me, lost answer replies recovered after reload without another POST, replay deduplication and durable offline warnings; identity replies never satisfy DBA approvals');
    await verifyCallbackBrowsers(harness, a, b, pairId, checkProtection);
    await verifyDbaBrowsers(harness, b, a, pairId, checkProtection);
  } finally {
    if (harness.failures.length) console.error('Browser provider failures:', harness.failures.join('; '));
    await harness.close();
  }
}
