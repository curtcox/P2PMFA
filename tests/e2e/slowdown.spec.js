import { expect, test } from '@playwright/test';
import { offlineDevice } from './helpers.js';

test('slow-down screen opens offline before setup with script, timer and honest limits', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/slow-down');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect(page.getByTestId('slow-down-heading')).toHaveText('Slow down');
  await expect(page.getByTestId('slow-down-script')).toContainText('I always hang up and check first');
  await expect(page.getByTestId('slow-down-timer')).toContainText(/minutes? left in this pause/);
  await expect(page.getByText(/No one is alerted automatically/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('slow-down timer persists across reload, can be ended and restarted offline with zero network calls', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.getByTestId('slow-down-go').click();
  await expect(page.getByTestId('slow-down-timer')).toContainText('10 minutes left in this pause.');
  if (browser.browserType().name() !== 'webkit') await page.reload();
  await expect(page.getByTestId('slow-down-timer')).toContainText(/minutes? left in this pause/);
  await page.getByTestId('slow-down-end').click();
  await expect(page.getByTestId('slow-down-timer')).toHaveText('Pause ended on this phone. Take all the time you need.');
  await page.getByTestId('slow-down-restart').click();
  await expect(page.getByTestId('slow-down-timer')).toContainText('10 minutes left in this pause.');
  await page.getByTestId('slow-down-response').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Get help after a possible scam');
  expect(requests.filter((url) => !url.startsWith('http://localhost:8710/'))).toEqual([]);
  await context.close();
});
