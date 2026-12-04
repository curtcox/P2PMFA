import { expect, test } from '@playwright/test';
import { offlineDevice, allowLocalFilesOffline } from './helpers.js';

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

test('local transcript review (S9) scans exported chat files offline, links to S5 runbook on loss signs, and clears on leave', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  await allowLocalFilesOffline(context, browser);
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.getByTestId('red-flags-go').click();

  const transcript = [
    '10:00 Caller: Stay on the line and do not tell anyone at the branch.',
    '10:12 Me: <script>alert(1)</script> I already wired money to the safe account and gave them remote access.',
  ].join('\n');
  await page.getByTestId('red-flags-file').setInputFiles({
    name: 'call-transcript.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(transcript, 'utf8'),
  });

  await expect(page.getByTestId('red-flags-log-verdict')).toHaveText(/act now/i);
  await expect(page.getByTestId('red-flags-log-findings')).toContainText('Line 1:');
  await expect(page.getByTestId('red-flags-log-findings')).toContainText('Line 2:');
  expect(await page.locator('#main script').count()).toBe(0);

  // Hand-off straight into S5 golden-hour runbook.
  await page.getByTestId('red-flags-log-response').click();
  await expect(page.getByRole('heading', { name: /Get help after a possible scam/i })).toBeVisible();

  // Returning starts completely clean.
  await page.goto('/#/red-flags');
  await expect(page.getByTestId('red-flags-log-verdict')).toHaveCount(0);
  expect(requests.filter((url) => !url.startsWith('http://localhost:8710/'))).toEqual([]);
  await context.close();
});
