import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { offlineDevice } from './helpers.js';

test('payment change check runs offline, asks for a call back and a second person, and clears on leave', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Robin');
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('payment-change-go').click();
  await expect(page.getByTestId('pc-title')).toHaveText('Payment change check');

  await page.getByTestId('pc-run').click();
  await expect(page.getByTestId('pc-verdict')).toHaveText('Do not pay to the new details yet');
  await expect(page.getByTestId('pc-missing')).toContainText('How the request arrived');

  await page.getByTestId('pc-kind-details').check();
  await page.getByTestId('pc-channel-email').check();
  await page.getByTestId('pc-requester').fill('Acme Supplies <b>x</b>');
  await page.getByTestId('pc-source-request').check();
  await page.getByTestId('pc-result-confirmed').check();
  await page.getByTestId('pc-spoke-to').fill('Dana');
  await page.getByTestId('pc-run').click();
  await expect(page.getByTestId('pc-reasons')).toContainText('came from the request itself');

  await page.getByTestId('pc-source-records').check();
  await page.getByTestId('pc-large').check();
  await page.getByTestId('pc-run').click();
  await expect(page.getByTestId('pc-reasons')).toContainText('A second person must check this themselves');

  await page.getByTestId('pc-second-name').fill('Lee');
  await page.getByTestId('pc-second-checked').check();
  await page.getByTestId('pc-run').click();
  await expect(page.getByTestId('pc-verdict')).toHaveText('Checks done');
  await expect(page.getByTestId('pc-steps')).toContainText('small test amount');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pc-download').click()]);
  const record = await readFile(await download.path(), 'utf8');
  expect(record).toContain('From: Acme Supplies <b>x</b>');
  expect(record).toContain('Second person: Lee (checked the invoice and call-back note)');
  expect(record).toContain('Next step: checks done; follow normal payment rules');

  await page.getByTestId('pc-pressure-skip').check();
  await page.getByTestId('pc-run').click();
  await expect(page.getByTestId('pc-verdict')).toHaveText('Do not pay to the new details yet');
  await expect(page.getByTestId('pc-reasons')).toContainText('however senior');
  await expect(page.getByTestId('pc-response')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByTestId('pc-clear').click();
  await expect(page.getByTestId('pc-requester')).toHaveValue('');
  await expect(page.getByTestId('pc-result')).toBeEmpty();

  await page.getByTestId('pc-requester').fill('Another supplier');
  await page.getByTestId('back').click();
  await page.getByTestId('payment-change-go').click();
  await expect(page.getByTestId('pc-requester')).toHaveValue('');
  await expect(page.getByTestId('pc-kind-details')).not.toBeChecked();
  expect(await page.evaluate(() => Object.values(localStorage).join(''))).not.toContain('Acme');
  expect(requests.filter((url) => !url.startsWith('http://localhost:8710/') && !url.startsWith('blob:'))).toEqual([]);
  await context.close();
});
