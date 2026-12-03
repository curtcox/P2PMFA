import { expect } from '@playwright/test';

/** Load mailbox code before disabling transports. No CryptoKeys are stored (macOS WebKit). */
export async function loadMailbox(page) {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(async () => {
    window.mailbox = {
      ...await import('/js/alert-storage.js'), ...await import('/js/alert-inbox.js'),
      ...await import('/js/alert-outbox.js'), ...await import('/js/alert-dispatch.js'),
      ...await import('/js/providers/subetha.js'), ...await import('/js/sharing.js'),
      ...await import('/js/disclosures.js'), ...await import('/js/store.js'),
      ...await import('/js/core/circle-alert.js'), ...await import('/js/core/protocol.js'),
      ...await import('/js/core/bytes.js'),
    };
  });
  await expect(page.getByTestId('my-name')).toBeVisible();
}

export async function inboxFixture(page) {
  return page.evaluate(async () => {
    const m = window.mailbox;
    const context = { pairId: new Uint8Array(16).fill(3), epoch: 0, direction: 'a2b' };
    const now = Math.floor(Date.now() / 1000), raw = new Uint8Array(32).fill(7);
    const key = await m.importSecret(raw);
    // Metadata-only saved pair avoids macOS WebKit's documented CryptoKey IDB crash.
    await m.putPair({ id: m.toHex(context.pairId), name: 'Invented test pair', role: 'a', epoch: 0 });
    const handle = await m.createAlertChannel(context, { now: () => now });
    const envelope = await m.sealCircleAlert(key, context, { created: now, expires: now + 600, reason: 'asked-to-wait', practice: true });
    return { handle, context: { ...context, pairId: Array.from(context.pairId) }, raw: Array.from(raw), now, envelope };
  });
}
