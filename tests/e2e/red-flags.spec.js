import { expect, test } from '@playwright/test';
import { offlineDevice } from './helpers.js';

test('red-flag checker runs offline, flags warning signs calmly, and clears pasted text on leave', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('red-flags-go').click();

  await page.getByTestId('red-flags-text').fill('Hi Dad, are we still on for Sunday dinner at 5?');
  await page.getByTestId('red-flags-run').click();
  await expect(page.getByTestId('red-flags-verdict')).toHaveText('No common warning sign matched');

  await page.getByTestId('flag-secrecy').check();
  await page.getByTestId('red-flags-text').fill('Do not hang up. Move your money to a safe account now.');
  await page.getByTestId('red-flags-run').click();
  await expect(page.getByTestId('red-flags-verdict')).toHaveText('Warning signs noticed — slow down');
  await expect(page.getByTestId('red-flags-signals')).toContainText('safe account');
  await expect(page.getByTestId('red-flags-signals')).toContainText('not to hang up');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Leaving clears pasted text and checklist selections; returning starts clean.
  await page.getByTestId('red-flags-slowdown').click();
  await expect(page.getByTestId('slow-down-heading')).toHaveText('Slow down');
  await page.goto('/#/red-flags');
  await expect(page.getByTestId('red-flags-text')).toHaveValue('');
  await expect(page.getByTestId('flag-secrecy')).not.toBeChecked();
  expect(requests.filter((url) => !url.startsWith('http://localhost:8710/'))).toEqual([]);
  await context.close();
});
