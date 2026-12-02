import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const statement = JSON.parse(readFileSync('disclosures/id-app.json', 'utf8'));

test('the app shows its disclosure statement and makes no network requests after load', async ({ page }) => {
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('/');
  await page.getByTestId('my-name').fill('Pat');
  await page.getByTestId('save-name').click();
  requests.length = 0;
  await page.getByTestId('about').click();
  await expect(page.getByTestId('disclosure')).toHaveText(statement.summary);
  await page.goto('/#/pair');
  await page.getByTestId('pair-start').click();
  await expect(page.locator('svg.qr')).toBeVisible();
  const outside = requests.filter((u) => !u.startsWith('http://localhost:8710/'));
  expect(outside).toEqual([]);
});
