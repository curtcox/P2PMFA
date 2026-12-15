import { expect, test } from '@playwright/test';
import { offlineDevice } from './helpers.js';

const id = 'ab'.repeat(16);

test('an unknown link says so, changes nothing and leads back to the start', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  for (const hash of ['#/nope', '#/limits/9', '#/pair/elsewhere', '#/grid/nope', '#main', '#/check/extra']) {
    await page.evaluate(value => { location.hash = value; }, hash);
    await expect(page.getByTestId('not-found'), hash).toHaveText('This link was not recognized');
    await expect(page).toHaveTitle(/^Link not recognized/);
  }
  await expect(page.locator('#main')).not.toContainText('extra');
  await page.getByTestId('not-found-home').click();
  await expect(page.getByRole('heading', { name: 'Hello, Pat' })).toBeVisible();
  await context.close();
});

test('a link to a pair or sheet this device does not have says so', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  for (const path of ['', '/check', '/mine?drill', '/prompts', '/answer-link', '/vouch', '/presence-setup']) {
    await page.evaluate(value => { location.hash = value; }, `#/p/${id}${path}`);
    await expect(page.getByTestId('not-found'), path).toHaveText('That pair is not on this device');
    await page.evaluate(() => { location.hash = '#/'; });
    await expect(page.getByRole('heading', { name: 'Hello, Pat' })).toBeVisible();
  }
  await page.evaluate(() => { location.hash = '#/grid/deadbeef'; });
  await expect(page.getByTestId('not-found')).toHaveText('That paper sheet is not on this device');
  await context.close();
});

test('an unknown link is reported before setup, and the start still opens setup', async ({ page }) => {
  await page.goto('/#/nope');
  await expect(page.getByTestId('not-found')).toBeVisible();
  await page.getByTestId('not-found-home').click();
  await expect(page.getByTestId('my-name')).toBeVisible();
});
