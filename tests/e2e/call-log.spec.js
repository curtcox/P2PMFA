import { expect, test } from '@playwright/test';
import { allowLocalFilesOffline, offlineDevice } from './helpers.js';

test('S9 call-log monitor scans multiple logs offline, hands off clean summary to S5 notes, builds Cronly templates and clears on leave', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  await allowLocalFilesOffline(context, browser);
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('call-log-go').click();

  await page.getByTestId('call-log-files').setInputFiles([
    {
      name: 'sunday-call.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Mom: Are we still on for dinner at 5?\nMe: Yes!', 'utf8'),
    },
    {
      name: 'bank-call.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Caller: <img src=x onerror=alert(1)> Do not tell anyone.\nYour side: I already wired the money to the safe account. Secret PIN 888999.', 'utf8'),
    },
  ]);

  await expect(page.getByTestId('call-log-verdict')).toHaveText(/act now/i);
  await expect(page.getByTestId('call-log-files-report')).toContainText('sunday-call.txt');
  await expect(page.getByTestId('call-log-files-report')).toContainText('bank-call.txt');
  expect(await page.locator('#main img').count()).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Build offline Cronly templates before leaving.
  await page.locator('details summary').click();
  await page.getByTestId('s9-gl-host').fill('guard-1234.twil.io');
  await page.getByTestId('s9-gl-build').click();
  await expect(page.getByTestId('s9-gl-json')).toHaveValue(/https:\/\/guard-1234\.twil\.io\/transcript-review/);
  await page.getByTestId('s9-ci-days').fill('3');
  await page.getByTestId('s9-ci-topic').fill('family.dad');
  await page.getByTestId('s9-ci-build').click();
  await expect(page.getByTestId('s9-ci-json')).toHaveValue(/0 16 \*\/3 \* \*/);

  // Explicit handoff into S5 get-help notes: saves only file names and signal titles, never raw quotes or PINs.
  await page.getByTestId('call-log-start-response').click();
  await expect(page.getByTestId('response-timeline')).toContainText('bank-call.txt');
  await expect(page.getByTestId('response-timeline')).not.toContainText('888999');

  // Returning to call-log starts completely clean.
  await page.goto('/#/call-log');
  await expect(page.getByTestId('call-log-verdict')).toHaveCount(0);
  await expect(page.getByTestId('s9-gl-host')).toHaveValue('');
  expect(requests.filter((url) => !url.startsWith('http://localhost:8710/'))).toEqual([]);
  await context.close();
});
