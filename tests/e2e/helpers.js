import { expect } from '@playwright/test';

/** Opens the app in a fresh context, waits for the offline cache, then goes offline. */
export async function offlineDevice(browser, name) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  // Playwright's WebKit cannot reload while offline even with a service worker; Chromium proves
  // the offline load, and WebKit still runs every step below with the network off.
  if (browser.browserType().name() !== 'webkit') await page.reload();
  await page.getByTestId('my-name').fill(name);
  await page.getByTestId('save-name').click();
  await expect(page.getByRole('heading', { name: `Hello, ${name}` })).toBeVisible();
  return { context, page };
}

export const words = async (page, testid) => (await page.getByTestId(testid).innerText()).split(/\s+/).filter(Boolean);

async function sendText(page, id) {
  await page.getByTestId(`${id}-show-text`).click();
  return page.getByTestId(`${id}-text`).inputValue();
}

async function receiveText(page, id, text) {
  await page.getByTestId(`${id}-use-text`).click();
  await page.getByTestId(`${id}-paste`).fill(text);
  await page.getByTestId(`${id}-submit`).click();
}

/** Pairs two devices by the text fallback. Returns the confirmation words both showed. */
export async function pairByText(a, b) {
  await a.getByTestId('pair-new').click();
  await a.getByTestId('pair-start').click();
  await b.getByTestId('pair-new').click();
  await b.getByTestId('pair-join').click();
  await receiveText(b, 'm1', await sendText(a, 'm1'));
  await a.getByTestId('next').click();
  await receiveText(a, 'm2', await sendText(b, 'm2'));
  const m3 = await sendText(a, 'm3');
  await b.getByTestId('next').click();
  await receiveText(b, 'm3', m3);
  await a.getByTestId('next').click();
  const wa = await words(a, 'confirm-words');
  const wb = await words(b, 'confirm-words');
  expect(wa).toHaveLength(3);
  expect(wa).toEqual(wb);
  await a.getByTestId('confirm-match').click();
  await b.getByTestId('confirm-match').click();
  return wa;
}


/** WebKit cannot navigate offline; replay only its saved cache while network stays blocked. */
export async function reloadOffline(page, context) {
  if (context.browser().browserType().name() !== 'webkit') { await page.reload(); return; }
  const saved = await page.evaluate(async () => {
    const files = {};
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        const url = new URL(request.url); url.search = ''; url.hash = '';
        files[url.href] = { status: response.status, headers: Object.fromEntries(response.headers), bytes: [...new Uint8Array(await response.arrayBuffer())] };
      }
    }
    return files;
  });
  const cachedOnly = route => {
    const url = new URL(route.request().url()); url.search = ''; url.hash = '';
    const response = route.request().method() === 'GET' && saved[url.href];
    return response ? route.fulfill({ status: response.status, headers: response.headers, body: Buffer.from(response.bytes) }) : route.abort('internetdisconnected');
  };
  await context.route('**/*', cachedOnly); await context.setOffline(false);
  try { await page.reload(); }
  finally { await context.setOffline(true); await context.unroute('**/*', cachedOnly); }
}


/** WebKit's offline switch also blocks local File reads; deny network while files remain readable. */
export async function allowLocalFilesOffline(context, browser) {
  if (browser.browserType().name() !== 'webkit') return;
  await context.route('**/*', route => route.abort('internetdisconnected'));
  await context.setOffline(false);
}
