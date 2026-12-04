import { expect, test } from '@playwright/test';
import { offlineDevice } from './helpers.js';

test('device unlock guards private routes offline and survives reload', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Virtual platform authenticator uses Chromium CDP; real phones remain an owner check.');
  const { context, page } = await offlineDevice(browser, 'Pat');
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } });
  await page.getByTestId('about').click();
  await page.getByTestId('unlock-settings').click();
  await page.getByTestId('unlock-toggle').click();
  await expect(page.getByTestId('unlock-status')).toHaveText('Device unlock is on.');
  await page.getByTestId('lock-now').click();
  await expect(page.getByTestId('locked')).toBeVisible();
  // A hash change must not bypass the gate, including a direct paper-sheet URL.
  await page.evaluate(() => { location.hash = '#/grid/new'; });
  await expect(page.getByTestId('locked')).toBeVisible();
  await expect(page.getByTestId('grid-name')).toHaveCount(0);
  await page.evaluate(() => { location.hash = '#/disclosures'; });
  await expect(page.getByTestId('locked')).toBeVisible();
  await expect(page.getByTestId('sharing-history')).toHaveCount(0);
  await page.evaluate(() => { location.hash = '#/grid/new'; });
  // Cancellation must leave the gate locked.
  await cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId, enabled: false });
  await page.getByTestId('unlock').click();
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect(page.getByTestId('locked')).toBeVisible();
  await expect(page.getByTestId('grid-name')).toHaveCount(0);
  await cdp.send('WebAuthn.setAutomaticPresenceSimulation', { authenticatorId, enabled: true });
  await page.getByTestId('unlock').click();
  await expect(page.getByTestId('grid-name')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('locked')).toBeVisible();
  await expect(page.getByTestId('grid-name')).toHaveCount(0);
  await page.getByTestId('unlock').click();
  await expect(page.getByTestId('grid-name')).toBeVisible();
  // Leave the app and return. A late async mount must not replace the lock.
  await page.evaluate(async () => {
    window.dispatchEvent(new Event('pagehide'));
    const { h, mount } = await import('/js/ui.js');
    mount('Late private screen', h('h1', {}, 'Private words'));
  });
  await expect(page.getByTestId('locked')).toBeVisible();
  await expect(page.getByText('Private words')).toHaveCount(0);
  await page.getByTestId('unlock').click();
  await expect(page.getByTestId('grid-name')).toBeVisible();
  await page.evaluate(() => { location.hash = '#/unlock-settings'; });
  await page.getByTestId('unlock-toggle').click();
  await expect(page.getByTestId('unlock-status')).toHaveText('Device unlock is off.');
  await page.reload();
  await expect(page.getByTestId('unlock-status')).toHaveText('Device unlock is off.');
  await context.close();
});

test('browsers without device unlock keep the optional gate off', async ({ page }) => {
  await page.addInitScript(() => { window.PublicKeyCredential = undefined; });
  await page.goto('/');
  await page.getByTestId('my-name').fill('Pat');
  await page.getByTestId('save-name').click();
  await page.getByTestId('about').click();
  await page.getByTestId('unlock-settings').click();
  await expect(page.getByTestId('unlock-status')).toHaveText('Device unlock is off.');
  await expect(page.getByTestId('unlock-toggle')).toHaveCount(0);
  await expect(page.getByTestId('unlock-security-key')).toHaveCount(0);
});

test('FIDO2 roaming security key (H4) can lock and unlock the app offline', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Virtual USB authenticator uses Chromium CDP.');
  const { context, page } = await offlineDevice(browser, 'Pat');
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'usb', hasResidentKey: false,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } });
  await page.getByTestId('tokens-go').click();
  await page.getByTestId('tokens-unlock').click();
  await page.getByTestId('unlock-security-key').click();
  await expect(page.getByTestId('unlock-status')).toHaveText('Device unlock is on (FIDO2 security key).');
  await page.getByTestId('lock-now').click();
  await expect(page.getByTestId('locked')).toBeVisible();
  await expect(page.getByText(/FIDO2 security key/i)).toBeVisible();
  await page.getByTestId('unlock').click();
  await expect(page.getByTestId('unlock-status')).toHaveText('Device unlock is on (FIDO2 security key).');
  await page.reload();
  await expect(page.getByTestId('locked')).toBeVisible();
  await page.getByTestId('unlock').click();
  await page.getByTestId('unlock-toggle').click();
  await expect(page.getByTestId('unlock-status')).toHaveText('Device unlock is off.');
  await context.close();
});
