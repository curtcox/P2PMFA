import { expect, test } from '@playwright/test';
import { offlineDevice } from './helpers.js';

const SYNC = `IS${'d'.repeat(32)}`;

test('guarded-line setup builds a settings file offline, explains problems plainly and clears on leave', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('guarded-line-go').click();

  await page.getByTestId('gl-build').click();
  await expect(page.getByTestId('gl-errors')).toContainText('Your phone number');
  await expect(page.getByTestId('gl-env')).toHaveCount(0);

  await page.getByTestId('gl-owner-name').fill('Grandma Pat');
  await page.getByTestId('gl-owner-number').fill('(202) 555-0123');
  await page.getByTestId('gl-allow-name-0').fill('Sam');
  await page.getByTestId('gl-allow-number-0').fill('202.555.0188');
  await page.getByTestId('gl-circle-0').fill('202 555 0123');
  await page.getByTestId('gl-sync').fill(SYNC);
  await page.getByTestId('gl-build').click();
  await expect(page.getByTestId('gl-errors')).toContainText('your own number');

  await page.getByTestId('gl-circle-0').fill('202-555-0177');
  await page.getByTestId('gl-keep').selectOption({ label: '3 days' });
  await page.getByTestId('gl-ask-words').check();
  await page.getByTestId('gl-elevenlabs-voice').fill('VoiceId123456');
  await page.getByTestId('gl-guarded-number').fill('(202) 555-0100');
  await page.getByTestId('gl-slowdown-webhook').check();
  await page.getByTestId('gl-export').check();
  await page.getByTestId('gl-build').click();
  const env = await page.getByTestId('gl-env').inputValue();
  expect(env).toContain('OWNER_NUMBER=+12025550123');
  expect(env).toContain('OWNER_NAME="Grandma Pat"');
  expect(env).toContain('ALLOW_LIST=+12025550188=Sam');
  expect(env).toContain('CIRCLE_NUMBERS=+12025550177');
  expect(env).toContain('TRANSCRIPT_TTL_SECONDS=259200');
  expect(env).toContain('ASK_FOR_WORDS=true');
  expect(env).toContain('ELEVENLABS_VOICE_ID=VoiceId123456');
  expect(env).toContain('ELEVENLABS_API_KEY=');
  expect(env).toContain('GUARDED_NUMBER=+12025550100');
  expect(env).toMatch(/SLOWDOWN_TOKEN=[A-Za-z0-9_-]{43}\n/);
  expect(env).toMatch(/EXPORT_TOKEN=[A-Za-z0-9_-]{43}\n/);
  await expect(page.getByTestId('gl-token-note')).toBeVisible();
  await expect(page.getByTestId('gl-slowdown-note')).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('gl-download').click()]);
  expect(download.suggestedFilename()).toBe('guarded-line.env');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByTestId('back').click();
  await page.goto('/#/guarded-line');
  await expect(page.getByTestId('gl-owner-number')).toHaveValue('');
  await expect(page.getByTestId('gl-env')).toHaveCount(0);
  expect(requests.filter((url) => !url.startsWith('http://localhost:8710/') && !url.startsWith('blob:'))).toEqual([]);
  await context.close();
});
