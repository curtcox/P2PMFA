import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { offlineDevice } from './helpers.js';

test('limits choices persist offline without claiming a bank setting was changed', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('limits').click();
  await expect(page.getByTestId('limits-progress')).toHaveText('0 of 7 topics reviewed. 0 still to ask about.');
  await page.getByTestId('limits-step-0').click();
  await page.getByTestId('limits-ask').click();
  await expect(page.getByTestId('limits-title')).toHaveText('Ask about a wait for a new payee');
  await page.getByTestId('limits-unavailable').click();
  await page.getByTestId('back').click();
  await expect(page.getByTestId('limits-progress')).toHaveText('2 of 7 topics reviewed. 1 still to ask about.');
  if (browser.browserType().name() !== 'webkit') await page.reload();
  await expect(page.getByTestId('limits-progress')).toHaveText('2 of 7 topics reviewed. 1 still to ask about.');
  await expect(page.getByText(/cannot set a bank limit/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

test('response notes stay local, survive reload, and export only on request', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.getByTestId('response').click();
  await expect(page.getByText('No one is alerted by this screen. Call someone you choose yourself.')).toBeVisible();
  await page.getByTestId('payment-method').selectOption('gift');
  await expect(page.getByTestId('payment-help')).toContainText('Keep the card and receipt');
  await page.getByTestId('response-start').click();
  await page.getByTestId('response-note').fill('<img src=x onerror=alert(1)> Called my bank; case sample.');
  await page.getByTestId('response-save').click();
  await expect(page.getByTestId('response-timeline')).toContainText('<img src=x onerror=alert(1)>');
  expect(await page.locator('#main img').count()).toBe(0);
  await page.getByTestId('response-done-contact').click();
  await expect(page.getByTestId('response-done-contact')).toHaveCount(0);
  if (browser.browserType().name() !== 'webkit') await page.reload();
  await expect(page.getByTestId('response-timeline')).toContainText('Called my bank; case sample.');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('response-export').click()]);
  const content = await readFile(await download.path(), 'utf8');
  expect(content).toContain('Private, unencrypted copy');
  expect(content).toContain('Called my bank; case sample.');
  expect(content).toContain('Bring in someone you choose: not marked done');
  await page.getByTestId('response-delete').click();
  await expect(page.getByTestId('response-timeline')).toContainText('Called my bank');
  await page.getByTestId('response-delete').click();
  await expect(page.getByTestId('response-start')).toBeVisible();
  expect(requests.filter((url) => !url.startsWith('http://localhost:8710/'))).toEqual([]);
  await context.close();
});

test('public printable guides are reachable and readable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pages = [
    'procedures/safe-word.html',
    'procedures/limits-checkup.html',
    'procedures/after-a-scam.html',
    'procedures/pairing-and-drills.html',
    'procedures/split-custody.html',
    'procedures/less-to-work-with.html',
    'procedures/after-an-incident.html',
    'procedures/liveness-checks.html',
    'procedures/helpful-devices.html',
    'procedures/at-work.html',
    'print/recovery-sheet.html',
  ];
  for (const path of pages) {
    await page.goto(`http://localhost:8711/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
