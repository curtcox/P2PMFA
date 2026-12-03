import { expect, test } from '@playwright/test';
import { inboxFixture, loadMailbox } from './mailbox-helpers.js';

test('provider direction and current stored practice proof are required at the verification commit', async ({ page }) => {
  await loadMailbox(page);
  const fixture = await inboxFixture(page);
  const result = await page.evaluate(async f => {
    const m = window.mailbox, now = () => f.now;
    const binding = { provider: 'subetha', topic: '@owner/alerts', actorHandle: 'owner',
      purpose: 'send', readerAccountId: 'acct_01K00000000000000000000000' };
    const context = { pairId: Uint8Array.from(f.context.pairId), epoch: 0, direction: 'a2b' };
    let directionError;
    try { await m.createAlertChannel({ ...context, direction: 'b2a' }, { providerBinding: binding, now }); }
    catch (e) { directionError = e.message; }
    const handle = await m.createAlertChannel(context, { providerBinding: binding, now });
    const row = await m.queueOutgoingAlert(handle, await m.importSecret(Uint8Array.from(f.raw)),
      { created: f.now, expires: f.now + 600, reason: 'asked-to-wait', practice: true },
      { operationId: '11111111-1111-4111-8111-111111111111', now });
    const claim = await m.beginOutgoingAttempt(handle, row.id, { now });
    const receiptId = '01K00000000000000000000000';
    await m.reconcileOutgoingAttempt(handle, row.id, claim.attempt, { outcome: 'delivered', receiptId }, { now });
    const failures = [];
    for (const [proof, clock] of [[{}, now], [{ receiptId }, () => f.now + 600]]) {
      try { await m.verifyAlertChannel(handle, proof, { now: clock }); }
      catch (e) { failures.push(e.message); }
    }
    const before = await m.readAlertChannel(handle, now);
    await m.verifyAlertChannel(handle, { receiptId }, { now });
    const verified = await m.readAlertChannel(handle, now);
    m.sharing.stopAll();
    let stopError;
    try { await m.verifyAlertChannel(handle, { receiptId }, { now }); }
    catch (e) { stopError = e.message; }
    return { directionError, failures, before, verified, stopError };
  }, fixture);
  expect(result.directionError).toContain('direction must match');
  expect(result.failures).toEqual(['A current stored practice receipt is required.', 'A current stored practice receipt is required.']);
  expect(result.before.verified).toBe(false);
  expect(result.verified).toMatchObject({ verified: true, verification: { at: fixture.now, receipt: '01K00000000000000000000000' } });
  expect(result.stopError).toContain('Sharing settings changed');
});
