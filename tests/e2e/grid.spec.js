import { expect, test } from '@playwright/test';
import { offlineDevice, words } from './helpers.js';

test('paper sheet: print, check a square once, give a square', async ({ browser }) => {
  const { page } = await offlineDevice(browser, 'Sam');
  await page.getByTestId('grids').click();
  await page.getByTestId('grid-new').click();
  await page.getByTestId('grid-name').fill('Grandpa');
  await page.getByTestId('grid-create').click();
  const sheet = page.getByTestId('sheet');
  await expect(sheet.locator('tbody td')).toHaveCount(36);
  const printed = await sheet.locator('tbody tr').evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('td')].map((td) => td.textContent)));

  await page.getByTestId('back').click();
  await page.getByTestId('grid-check').click();
  const cell = (await page.getByTestId('grid-cell').innerText()).match(/Row ([A-F]), column (\d)/);
  const expected = await words(page, 'expected-words');
  expect(printed['ABCDEF'.indexOf(cell[1])][Number(cell[2]) - 1]).toBe(expected.join(' '));
  await page.getByTestId('same').click();
  await expect(page.getByTestId('verified')).toBeVisible();
  await page.getByTestId('done').click();
  await expect(page.getByTestId('grid-left')).toContainText('35 of 36');

  await page.getByTestId('grid-give').click();
  await page.getByTestId('give-row').selectOption(cell[1]);
  await page.getByTestId('give-col').selectOption(cell[2]);
  await page.getByTestId('give-show').click();
  await expect(page.getByText(/already used/)).toBeVisible();
});
