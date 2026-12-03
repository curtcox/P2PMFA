import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { offlineDevice } from './helpers.js';

const upload = (name, text) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
const sample = '<img src=x onerror=alert(1)> Called my bank — café. ' + 'a'.repeat(150);

async function allowLocalFilesOffline(context, browser) {
  if (browser.browserType().name() !== 'webkit') return;
  // Playwright WebKit's offline switch blocks File.text/FileReader too (NotReadableError),
  // even for real disk files. Block network requests while allowing local file reads.
  await context.route('**/*', (route) => route.abort('internetdisconnected'));
  await context.setOffline(false);
}

test('encrypted notes open offline on a fresh recipient device and do not replace local notes', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  await page.getByTestId('response').click();
  await page.getByTestId('response-start').click();
  await page.getByTestId('response-note').fill(sample);
  await page.getByTestId('response-save').click();
  await page.getByTestId('response-encrypted').click();
  await page.getByTestId('evidence-make').click();
  await expect(page.getByTestId('evidence-download')).toBeVisible();
  const download = async (testid) => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]);
    return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
  };
  const bundle = await download('evidence-download');
  const key = await download('evidence-key-download');
  expect(bundle.text).not.toContain('Called my bank');
  expect(bundle.name.replace('.json', '-key.json')).toBe(key.name);
  // The original local notes remain unchanged.
  expect(await page.evaluate(async () => (await (await import('/js/store.js')).getSetting('responseNotes')).entries[0].text)).toBe(sample);

  const receiver = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const other = await receiver.newPage();
  const outside = [];
  other.on('request', (request) => { if (!request.url().startsWith('http://localhost:8710/')) outside.push(request.url()); });
  await other.goto('/#/evidence');
  await other.evaluate(() => navigator.serviceWorker.ready);
  await other.reload();
  await receiver.setOffline(true);
  if (browser.browserType().name() !== 'webkit') await other.reload();
  await allowLocalFilesOffline(receiver, browser);
  await expect(other.getByRole('heading', { name: 'Open encrypted notes', exact: true })).toBeVisible();
  await other.getByTestId('evidence-open').click();
  await expect(other.getByTestId('evidence-error')).toContainText('Choose both');
  await other.getByTestId('evidence-bundle').setInputFiles(upload(bundle.name, bundle.text));
  await other.getByTestId('evidence-key').setInputFiles(upload(key.name, key.text));
  await other.getByTestId('evidence-open').click();
  await expect(other.getByTestId('evidence-plaintext')).toContainText(sample);
  expect(await other.locator('#main img').count()).toBe(0);
  expect(await other.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await other.evaluate(async () => (await import('/js/store.js')).getSetting('responseNotes'))).toBeUndefined();
  expect(await other.evaluate(async () => (await import('/js/store.js')).getSetting('myName'))).toBeUndefined();

  // A new file choice clears the previous plaintext before another attempt.
  const wrongKey = JSON.stringify({ ...JSON.parse(key.text), key: 'A'.repeat(43) });
  await other.getByTestId('evidence-key').setInputFiles(upload(key.name, wrongKey));
  await expect(other.getByTestId('evidence-plaintext')).toHaveCount(0);
  await other.getByTestId('evidence-open').click();
  await expect(other.getByTestId('evidence-error')).toContainText('could not be opened');
  const tampered = JSON.parse(bundle.text);
  const bytes = Buffer.from(tampered.ciphertext, 'base64url');
  bytes[0] ^= 1;
  tampered.ciphertext = bytes.toString('base64url');
  await other.getByTestId('evidence-key').setInputFiles(upload(key.name, key.text));
  await other.getByTestId('evidence-bundle').setInputFiles(upload(bundle.name, JSON.stringify(tampered)));
  await other.getByTestId('evidence-open').click();
  await expect(other.getByTestId('evidence-error')).toContainText('could not be opened');
  await expect(other.getByTestId('evidence-plaintext')).toHaveCount(0);
  await other.getByTestId('evidence-key').setInputFiles(upload('large-key.json', 'x'.repeat(257)));
  await other.getByTestId('evidence-open').click();
  await expect(other.getByTestId('evidence-error')).toContainText('too large');
  await other.getByTestId('evidence-bundle').setInputFiles(upload(bundle.name, bundle.text));
  await other.getByTestId('evidence-key').setInputFiles(upload(key.name, key.text));
  await other.getByTestId('evidence-open').click();
  await expect(other.getByTestId('evidence-plaintext')).toContainText(sample);
  await other.getByTestId('evidence-close').click();
  await expect(other.getByTestId('evidence-plaintext')).toHaveCount(0);
  await expect(other.getByTestId('evidence-bundle')).toHaveValue('');
  await expect(other.getByTestId('evidence-key')).toHaveValue('');
  expect(outside).toEqual([]);
  await receiver.close();
  await context.close();
});

test('leaving during encryption discards the late result and revokes finished downloads', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  await page.getByTestId('response').click();
  await page.getByTestId('response-start').click();
  await page.getByTestId('response-encrypted').click();
  await page.evaluate(() => {
    const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    crypto.subtle.encrypt = async (...args) => {
      const result = await encrypt(...args);
      await new Promise((resolve) => { window.finishEncryption = resolve; });
      return result;
    };
    window.createdURLs = [];
    window.revokedURLs = [];
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { const url = create(blob); window.createdURLs.push(url); return url; };
    URL.revokeObjectURL = (url) => { window.revokedURLs.push(url); revoke(url); };
  });
  await page.getByTestId('evidence-make').click();
  await expect.poll(() => page.evaluate(() => !!window.finishEncryption)).toBe(true);
  await page.locator('.brand').click();
  await expect(page.getByRole('heading', { name: 'Hello, Pat' })).toBeVisible();
  await page.evaluate(() => { window.finishEncryption(); });
  expect(await page.evaluate(() => window.createdURLs)).toEqual([]);
  await page.getByTestId('response').click();
  await page.getByTestId('response-encrypted').click();
  // The response screen creates its own unencrypted export URL; track only the next encrypted export.
  await page.evaluate(() => { window.finishEncryption = null; window.createdURLs = []; window.revokedURLs = []; });
  await page.getByTestId('evidence-make').click();
  await expect.poll(() => page.evaluate(() => !!window.finishEncryption)).toBe(true);
  await page.evaluate(() => { window.finishEncryption(); });
  await expect(page.getByTestId('evidence-download')).toBeVisible();
  const created = await page.evaluate(() => window.createdURLs);
  expect(created).toHaveLength(2);
  await page.locator('.brand').click();
  await expect(page.getByRole('heading', { name: 'Hello, Pat' })).toBeVisible();
  expect(await page.evaluate(() => window.revokedURLs)).toEqual(expect.arrayContaining(created));
  await context.close();
});

test('changing a selected file discards a late decryption result', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  await allowLocalFilesOffline(context, browser);
  const { vectors } = JSON.parse(await readFile('spec/evidence-vectors.json', 'utf8'));
  const vector = vectors[1];
  await page.getByTestId('evidence').click();
  await page.getByTestId('evidence-bundle').setInputFiles(upload('notes.json', JSON.stringify(vector.bundle)));
  await page.getByTestId('evidence-key').setInputFiles(upload('key.json', JSON.stringify(vector.keyFile)));
  await page.evaluate(() => {
    const decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
    crypto.subtle.decrypt = async (...args) => {
      const result = await decrypt(...args);
      await new Promise((resolve) => { window.finishDecryption = resolve; });
      return result;
    };
  });
  await page.getByTestId('evidence-open').click();
  await expect.poll(() => page.evaluate(() => !!window.finishDecryption)).toBe(true);
  await page.getByTestId('evidence-key').setInputFiles(upload('other-key.json', JSON.stringify(vectors[0].keyFile)));
  await page.evaluate(() => { window.finishDecryption(); });
  await expect(page.getByTestId('evidence-open')).toBeEnabled();
  await expect(page.getByTestId('evidence-plaintext')).toHaveCount(0);
  await page.getByTestId('evidence-open').click();
  await expect(page.getByTestId('evidence-error')).toContainText('could not be opened');
  await context.close();
});
