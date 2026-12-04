import { expect, test } from '@playwright/test';
import { offlineDevice, pairByText } from './helpers.js';

test('NFC token helper builds slow-down and pair URLs offline and writes via Web NFC when present', async ({ browser }) => {
  const alice = await offlineDevice(browser, 'Alice');
  const bob = await offlineDevice(browser, 'Bob');
  try {
    await pairByText(alice.page, bob.page);
    await alice.page.evaluate(() => {
      window.writtenNdef = [];
      window.NDEFReader = class {
        async write(message) {
          window.writtenNdef.push(message);
        }
      };
    });
    await alice.page.goto('#/tokens');
    await expect(alice.page.getByTestId('token-url')).toHaveValue('http://localhost:8710/#/slow-down');
    await expect(alice.page.locator('[data-testid="token-qr"] svg')).toHaveCount(1);

    // Write the slow-down URL to the mocked NFC tag.
    await alice.page.getByTestId('token-nfc-write').click();
    await expect(alice.page.getByTestId('token-status')).toContainText(/Written!/i);

    // Switch target to checking Bob's words.
    const bobCheckValue = await alice.page.getByTestId('token-target')
      .locator('option', { hasText: /Check Bob/ })
      .getAttribute('value');
    await alice.page.getByTestId('token-target').selectOption(bobCheckValue);
    const pairCheckUrl = await alice.page.getByTestId('token-url').inputValue();
    expect(pairCheckUrl).toMatch(/^http:\/\/localhost:8710\/#\/p\/[0-9a-f]{32}\/check$/);

    await alice.page.getByTestId('token-nfc-write').click();
    const written = await alice.page.evaluate(() => window.writtenNdef);
    expect(written).toEqual([
      { records: [{ recordType: 'url', data: 'http://localhost:8710/#/slow-down' }] },
      { records: [{ recordType: 'url', data: pairCheckUrl }] },
    ]);
  } finally {
    await alice.context.close();
    await bob.context.close();
  }
});

test('NFC slow-down tag link with query string works even before setup', async ({ page }) => {
  await page.goto('/#/slow-down?from=nfc');
  await expect(page.getByTestId('slow-down-heading')).toHaveText('Slow down');
  await expect(page.getByTestId('slow-down-script')).toBeVisible();
});
