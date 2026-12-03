import { expect, test } from '@playwright/test';
import { DISCLOSURES } from '../../app/js/disclosures.js';
import { offlineDevice } from './helpers.js';

test('the disclosure panel works offline before setup and shows every reviewed statement', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const outside = [];
  page.on('request', (request) => { if (!request.url().startsWith('http://localhost:8710/')) outside.push(request.url()); });
  await page.goto('/#/disclosures');
  await expect(page.getByRole('heading', { name: 'What this app sends', exact: true })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  if (browser.browserType().name() !== 'webkit') await page.reload();
  for (const statement of DISCLOSURES) {
    const card = page.getByTestId(`sharing-${statement.feature}`);
    await expect(card).toContainText(statement.summary);
    await expect(card).toContainText(statement.panel.mode === 'off' ? 'Off' : 'On this device');
    await expect(card.locator('details')).not.toHaveAttribute('open', '');
    await card.locator('summary').click();
    for (const send of statement.sends) for (const text of Object.values(send)) await expect(card.getByText(text, { exact: true })).toBeVisible();
    await card.locator('summary').click();
  }
  await expect(page.getByTestId('sharing-history')).toContainText('No app sharing requests');
  await page.getByTestId('sharing-stop').click();
  const state = await page.evaluate(async () => (await import('/js/sharing.js')).sharing.state());
  expect(state).toMatchObject({ stopped: true, choices: {}, saved: true });
  expect(state.revision).not.toBe('initial');
  if (browser.browserType().name() !== 'webkit') {
    await page.reload();
    expect(await page.evaluate(async () => (await import('/js/sharing.js')).sharing.state())).toEqual(state);
  }
  await expect(page.getByTestId('sharing-status')).toContainText('Local checks and notes still work');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(async () => (await import('/js/store.js')).getSetting('myName'))).toBeUndefined();
  expect(outside).toEqual([]);
  await context.close();
});

test('the stop button aborts another tab and clears its consent without removing local notes', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  if (browser.browserType().name() === 'webkit') await context.setOffline(false);
  const other = await context.newPage();
  await other.goto('/#/disclosures');
  await expect(other.getByTestId('sharing-stop')).toBeVisible();
  await context.setOffline(true);
  await other.evaluate(async () => {
    const { createSharingControls } = await import('/js/sharing.js');
    const { recordSharing, setSetting } = await import('/js/store.js');
    await setSetting('responseNotes', { entries: [{ text: 'Private invented notes' }] });
    // A synthetic adapter exercises the real guard. No transport or online feature is enabled.
    const controls = createSharingControls({
      statements: [{
        feature: 'test-alert', summary: 'An invented test alert.',
        panel: { label: 'Invented alert', mode: 'off', modes: ['own-account'] },
        sends: [{ what: 'Test alert', to: 'Test service', kept: 'Test only', stop: 'Stop all app sharing' }],
        network: [{ api: 'test-only', target: 'test.invalid' }],
      }], storage: localStorage, events: window, record: recordSharing,
    });
    controls.allow('test-alert', 'own-account', controls.state().revision);
    window.testAction = controls.run('test-alert', ({ signal }) => new Promise((_, reject) => {
      window.testActionStarted = true;
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    })).then(() => { window.testOutcome = 'finished'; }, (error) => { window.testOutcome = error.name; });
  });
  await expect.poll(() => other.evaluate(() => window.testActionStarted)).toBe(true);
  await page.getByTestId('disclosures').click();
  await page.getByTestId('sharing-stop').click();
  await expect.poll(() => other.evaluate(() => window.testOutcome)).toBe('AbortError');
  expect(await other.evaluate(async () => (await import('/js/sharing.js')).sharing.state())).toMatchObject({ stopped: true, choices: {} });
  await expect(other.getByTestId('sharing-status')).toContainText('sharing is off');
  if (browser.browserType().name() !== 'webkit') await page.reload();
  else { await page.locator('.brand').click(); await page.getByTestId('disclosures').click(); }
  await expect(page.getByTestId('sharing-history')).toContainText('Invented alert');
  await expect(page.getByTestId('sharing-history')).toContainText('Delivery is not confirmed');
  expect(await page.evaluate(async () => (await import('/js/store.js')).getSetting('responseNotes'))).toEqual({ entries: [{ text: 'Private invented notes' }] });
  await page.getByTestId('sharing-clear-history').click();
  await expect(page.getByTestId('sharing-history')).toContainText('No app sharing requests');
  expect(await page.evaluate(async () => (await import('/js/store.js')).getSetting('myName'))).toBe('Pat');
  await context.close();
});

test('version-one data survives migration and the sharing journal stays bounded across concurrent writes', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  // Stay on the app origin without running the current app before creating its old database.
  await page.goto('/icons/icon.svg');
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('p2pmfa', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('settings').put('Pat', 'myName');
      db.createObjectStore('pairs', { keyPath: 'id' }).put({ id: 'a'.repeat(32), name: 'Sam', trust: 'in-person' });
      db.createObjectStore('history', { keyPath: 'n', autoIncrement: true }).createIndex('pairId', 'pairId');
      db.createObjectStore('grids', { keyPath: 'id' });
    };
    request.onsuccess = () => { request.result.close(); resolve(); };
    request.onerror = () => reject(request.error);
  }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hello, Pat' })).toBeVisible();
  await expect(page.getByTestId('pair-Sam')).toBeVisible();
  const result = await page.evaluate(async () => {
    const { recordSharing, sharingHistory, SHARING_HISTORY_LIMIT } = await import('/js/store.js');
    const entry = (n) => ({ id: String(n).padStart(4, '0'), at: n, feature: 'fixture', title: 'Test <img src=x>', summary: 'Fixed disclosure text', mode: 'own-account', result: 'requested', sends: [{ what: 'Invented alert', to: 'Test service', kept: 'Test only', stop: 'Stop all app sharing' }] });
    await Promise.all(Array.from({ length: 115 }, (_, n) => recordSharing(entry(n))));
    await recordSharing({ ...entry(114), result: 'unconfirmed' });
    return { entries: await sharingHistory(), limit: SHARING_HISTORY_LIMIT };
  });
  expect(result.entries).toHaveLength(result.limit);
  expect(result.entries[0]).toMatchObject({ id: '0114', result: 'unconfirmed' });
  expect(result.entries.at(-1).id).toBe('0015');
  expect(new Set(result.entries.map((entry) => entry.id)).size).toBe(result.limit);
  await page.getByTestId('disclosures').click();
  await expect(page.getByTestId('sharing-history')).toContainText('Test <img src=x>');
  await expect(page.locator('#main img')).toHaveCount(0);
  await page.getByTestId('sharing-clear-history').click();
  await expect(page.getByTestId('sharing-history')).toContainText('No app sharing requests');
  await page.locator('.brand').click();
  await expect(page.getByTestId('pair-Sam')).toBeVisible();
  await context.close();
});

test('unavailable stop storage reports the limitation without changing local features', async ({ page }) => {
  await page.goto('/#/disclosures');
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; });
  await page.getByTestId('sharing-stop').click();
  await expect(page.getByTestId('sharing-status')).toContainText('Close other app tabs too');
  await expect(page.getByTestId('sharing-id-app')).toContainText('On this device');
});

test('an old tab blocking the database upgrade shows a recovery step and preserves its data', async ({ browser }) => {
  const context = await browser.newContext();
  const legacy = await context.newPage();
  await legacy.goto('/icons/icon.svg');
  await legacy.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('p2pmfa', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('settings').put('Pat', 'myName');
      db.createObjectStore('pairs', { keyPath: 'id' });
      db.createObjectStore('history', { keyPath: 'n', autoIncrement: true }).createIndex('pairId', 'pairId');
      db.createObjectStore('grids', { keyPath: 'id' });
    };
    request.onsuccess = () => { window.legacyDatabase = request.result; resolve(); };
    request.onerror = () => reject(request.error);
  }));
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your saved data could not be opened' })).toBeVisible();
  await expect(page.getByText('Close other P2PMFA tabs and windows, then reload this app.', { exact: true })).toBeVisible();
  await legacy.evaluate(() => { window.legacyDatabase.close(); });
  await legacy.close();
  await page.getByRole('button', { name: 'Reload this app' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Pat' })).toBeVisible();
  await page.getByTestId('disclosures').click();
  await expect(page.getByTestId('sharing-history')).toContainText('No app sharing requests');
  await context.close();
});
