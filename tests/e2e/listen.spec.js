import { expect, test } from '@playwright/test';
import { offlineDevice } from './helpers.js';

/** A stand-in for on-device recognition; `keepsLocal: false` models a cloud-only browser. */
function installFakeSpeech({ keepsLocal = true, status = 'available' } = {}) {
  window.__fakeRecs = [];
  class Fake {
    constructor() { window.__fakeRecs.push(this); this._local = false; this.running = false; }
    get processLocally() { return this._local; }
    set processLocally(v) { if (keepsLocal) this._local = v; }
    start() { this.running = true; }
    abort() { this.running = false; }
  }
  Fake.available = async () => status;
  Fake.install = async () => true;
  window.SpeechRecognition = Fake;
  window.webkitSpeechRecognition = Fake;
  window.__say = (text) => {
    const rec = window.__fakeRecs.at(-1);
    rec.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] });
  };
}

test('speakerphone listener needs an announcement, listens on device only, warns calmly and clears on leave', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  await page.evaluate(installFakeSpeech, {});
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('/#/listen');
  await expect(page.getByTestId('listen-script')).toContainText('app listening to this call');
  await expect(page.getByTestId('listen-start')).toBeDisabled();
  await page.getByTestId('listen-announced').check();
  await page.getByTestId('listen-start').click();
  await expect(page.getByTestId('listen-on')).toBeVisible();
  expect(await page.evaluate(() => window.__fakeRecs[0].processLocally && window.__fakeRecs[0].running)).toBe(true);

  await page.evaluate(() => window.__say('Hi Grandma, it is me. I am in trouble.'));
  await expect(page.getByTestId('listen-lines')).toContainText('in trouble');
  await expect(page.getByTestId('listen-verdict')).toHaveCount(0);
  await page.evaluate(() => window.__say('Do not tell Mom. Go buy gift cards and read me the numbers.'));
  await expect(page.getByTestId('listen-verdict')).toHaveText('Warning sign heard: slow down');
  await expect(page.getByTestId('listen-signals')).toContainText('Gift cards');
  await expect(page.getByTestId('listen-slowdown')).toBeVisible();

  await page.getByTestId('listen-stop').click();
  expect(await page.evaluate(() => window.__fakeRecs[0].running)).toBe(false);

  // Leaving clears every heard line.
  await page.getByTestId('back').click();
  await page.goto('/#/listen');
  await expect(page.getByTestId('listen-lines')).toBeEmpty();
  await expect(page.getByTestId('listen-verdict')).toHaveCount(0);
  expect(requests.filter((url) => !url.startsWith('http://localhost:8710/'))).toEqual([]);
  await context.close();
});

test('listener stays off when the browser will not keep speech local, and typed lines still work', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  await page.evaluate(installFakeSpeech, { keepsLocal: false });
  await page.goto('/#/listen');
  await page.getByTestId('listen-announced').check();
  await page.getByTestId('listen-start').click();
  await expect(page.getByTestId('listen-error')).toContainText('this device');
  await expect(page.getByTestId('listen-start')).toHaveCount(0);
  expect(await page.evaluate(() => window.__fakeRecs.some((r) => r.running))).toBe(false);

  await page.getByTestId('listen-typed').fill('I already wired the money to the safe account.');
  await page.getByTestId('listen-typed').press('Enter');
  await expect(page.getByTestId('listen-verdict')).toContainText('already have been paid');
  await expect(page.getByTestId('listen-response')).toHaveText('Get help now');
  await page.getByTestId('listen-clear').click();
  await expect(page.getByTestId('listen-lines')).toBeEmpty();
  await context.close();
});

test('listener offers the speech pack download only on a tap', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  await page.evaluate(installFakeSpeech, { status: 'downloadable' });
  await page.goto('/#/listen');
  await expect(page.getByTestId('listen-install')).toHaveText('Get the speech pack');
  await expect(page.getByTestId('listen-start')).toHaveCount(0);
  await context.close();
});
