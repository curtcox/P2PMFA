import { expect, test } from '@playwright/test';
import { routeProvider } from './provider-route.js';
import { reloadOffline } from './helpers.js';

test('a service-worker-controlled page keeps mocked provider replies local and aborts paused requests', async ({ page, context }) => {
  const requests = []; let release;
  await routeProvider(context, 'https://hashbin.org/**', async route => {
    requests.push(route.request().method());
    if (route.request().url().endsWith('/paused')) await new Promise(resolve => { release = resolve; });
    await route.fulfill({ status: 201, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"stored":true}' });
  });
  await page.goto('/'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  expect(await page.evaluate(async () => {
    const response = await fetch('https://hashbin.org/reply', { method: 'POST', body: 'invented' });
    return { status: response.status, value: await response.json() };
  })).toEqual({ status: 201, value: { stored: true } });
  await page.evaluate(() => {
    window.probeAbort = new AbortController();
    window.probeResult = fetch('https://hashbin.org/paused', { signal: window.probeAbort.signal }).then(() => 'unexpected reply', error => error.name);
  });
  await expect.poll(() => requests.length).toBe(2);
  await page.evaluate(() => window.probeAbort.abort());
  expect(await page.evaluate(() => window.probeResult)).toBe('AbortError');
  release();
  await context.setOffline(true); await reloadOffline(page, context);
  await expect(page.getByTestId('my-name')).toBeVisible();
  expect(requests).toEqual(['POST', 'GET']);
});
