import { expect, test } from '@playwright/test';
import { offlineDevice, pairByText, words } from './helpers.js';

test('leaving pairing stops a camera stream whose permission resolves late', async ({ browser }) => {
  const { context, page } = await offlineDevice(browser, 'Pat');
  await page.evaluate(() => {
    window.stoppedTracks = 0;
    // WebKit can replace the MediaDevices wrapper between routes. Mock its shared prototype.
    Object.getPrototypeOf(navigator.mediaDevices).getUserMedia = () => new Promise((resolve) => {
      window.grantCamera = () => {
        const stream = new MediaStream();
        stream.getTracks = () => [{ stop: () => { window.stoppedTracks++; } }];
        resolve(stream);
      };
    });
  });
  await page.getByTestId('pair-new').click();
  await page.getByTestId('pair-join').click();
  await expect.poll(() => page.evaluate(() => typeof window.grantCamera)).toBe('function');
  await page.getByTestId('back').click();
  await page.evaluate(() => window.grantCamera());
  await expect.poll(() => page.evaluate(() => window.stoppedTracks)).toBe(1);
  await expect(page.getByTestId('pair-start')).toBeVisible();
  await context.close();
});

test('the camera reads a pairing code without the browser having its own reader', async ({ browser }) => {
  const a = await offlineDevice(browser, 'Pat'), b = await offlineDevice(browser, 'Sam');
  await a.page.getByTestId('pair-new').click(); await a.page.getByTestId('pair-start').click();
  const code = await a.page.locator('svg.qr').evaluate(svg => new XMLSerializer().serializeToString(svg));
  await b.page.evaluate(async code => {
    delete globalThis.BarcodeDetector;
    const image = new Image(); image.src = `data:image/svg+xml,${encodeURIComponent(code.replace('<svg', '<svg width="480" height="480"'))}`; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480;
    const draw = () => { const c = canvas.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 640, 480); c.drawImage(image, 80, 0); };
    draw(); setInterval(draw, 50);
    Object.getPrototypeOf(navigator.mediaDevices).getUserMedia = async () => canvas.captureStream(20);
  }, code);
  await b.page.getByTestId('pair-new').click(); await b.page.getByTestId('pair-join').click();
  await expect(b.page.getByRole('heading', { level: 1 })).toHaveText('Let them scan this');
  await a.context.close(); await b.context.close();
});

test('displayed words rotate across a time window while the screen stays open', async ({ browser }) => {
  const a = (await offlineDevice(browser, 'Ann')).page;
  const b = (await offlineDevice(browser, 'Ben')).page;
  await pairByText(a, b);
  await a.clock.install({ time: new Date('2026-12-02T12:04:55Z') });
  await b.clock.install({ time: new Date('2026-12-02T12:05:05Z') });
  await a.getByTestId('go-mine').click();
  const before = await words(a, 'my-words');
  await a.clock.runFor(10000);
  await b.getByTestId('go-check').click();
  const expected = await words(b, 'expected-words');
  expect(expected).not.toEqual(before);
  await expect.poll(() => words(a, 'my-words')).toEqual(expected);
  await a.getByTestId('back').click();
  await a.clock.runFor(300000);
  await expect(a.getByTestId('pair-title')).toBeVisible();
  await expect(a.getByTestId('my-words')).toHaveCount(0);
});

test('two offline devices pair and verify each other both ways (Phase 1 exit)', async ({ browser }) => {
  const alice = await offlineDevice(browser, 'Alice');
  const bob = await offlineDevice(browser, 'Bob');
  const a = alice.page;
  const b = bob.page;
  await pairByText(a, b);
  await expect(a.getByTestId('pair-title')).toHaveText('Bob');
  await expect(b.getByTestId('pair-title')).toHaveText('Alice');
  await expect(a.getByTestId('trust')).toHaveText(/at a distance/);

  // Bob called Alice: Bob reads his words, Alice checks them.
  await a.getByTestId('go-check').click();
  await b.getByTestId('go-mine').click();
  expect(await words(b, 'my-words')).toEqual(await words(a, 'expected-words'));
  await a.getByTestId('same').click();
  await expect(a.getByTestId('verified')).toBeVisible();

  // Alice called Bob: the other direction, with different words.
  await a.getByTestId('done').click();
  await b.getByTestId('back').click();
  await b.getByTestId('go-check').click();
  await a.getByTestId('go-mine').click();
  const aliceWords = await words(a, 'my-words');
  expect(aliceWords).toEqual(await words(b, 'expected-words'));
  await b.getByTestId('back').click();
  await b.getByTestId('go-mine').click();
  expect(await words(b, 'my-words')).not.toEqual(aliceWords);

  // Typed words that are wrong lead to the calm slow-down screen.
  await a.getByTestId('back').click();
  await a.getByTestId('go-check').click();
  await a.locator('summary', { hasText: 'Type what they said' }).click();
  for (const [i, w] of ['apple', 'apple', 'apple'].entries()) await a.getByTestId(`heard-${i}`).fill(w);
  await a.getByTestId('check-typed').click();
  await expect(a.getByTestId('slow-down')).toBeVisible();
});

test('request-bound question shows the prover what is being checked, and exposes a relay', async ({ browser }) => {
  const a = (await offlineDevice(browser, 'Grandma')).page;
  const b = (await offlineDevice(browser, 'Sam')).page;
  await pairByText(a, b);

  // Grandma checks a money request; the real Sam asked for money, so he answers.
  await a.getByTestId('go-ask').click();
  await a.getByTestId('kind-money').click();
  const challenge = await words(a, 'challenge-words');
  expect(challenge).toHaveLength(2);
  await b.getByTestId('go-answer').click();
  for (const [i, w] of challenge.entries()) await b.getByTestId(`challenge-${i}`).fill(w);
  await b.getByTestId('challenge-next').click();
  await expect(b.getByTestId('request-kind')).toHaveText('MONEY');
  await b.getByTestId('asked-yes').click();
  expect(await words(b, 'response-words')).toEqual(await words(a, 'expected-response'));
  await a.getByTestId('same').click();
  await expect(a.getByTestId('verified')).toBeVisible();

  // Relay: a scammer posing as Sam relays Grandma's new challenge to the real Sam.
  await a.getByTestId('done').click();
  await a.getByTestId('go-ask').click();
  await a.getByTestId('kind-money').click();
  const relayed = await words(a, 'challenge-words');
  await b.getByTestId('done').click();
  await b.getByTestId('go-answer').click();
  for (const [i, w] of relayed.entries()) await b.getByTestId(`challenge-${i}`).fill(w);
  await b.getByTestId('challenge-next').click();
  await expect(b.getByTestId('request-kind')).toHaveText('MONEY');
  await b.getByTestId('asked-no').click();
  await expect(b.getByTestId('not-me')).toBeVisible();
  await a.getByTestId('unanswered').click();
  await expect(a.getByTestId('slow-down')).toBeVisible();
});

test('practice checks are marked and recorded', async ({ browser }) => {
  const a = (await offlineDevice(browser, 'Ann')).page;
  const b = (await offlineDevice(browser, 'Ben')).page;
  await pairByText(a, b);
  await a.getByTestId('drill-check').click();
  await expect(a.getByTestId('practice')).toBeVisible();
  await b.getByTestId('go-mine').click();
  expect(await words(b, 'my-words')).toEqual(await words(a, 'expected-words'));
  await a.getByTestId('same').click();
  await expect(a.getByTestId('verified')).toHaveText(/Practice done/);
  await a.getByTestId('done').click();
  await expect(a.getByText(/Last practice:/)).toBeVisible();
  await a.getByTestId('go-details').click();
  await expect(a.getByTestId('history')).toContainText('practice code, verified');
});

test('refreshing codes together keeps both sides in step', async ({ browser }) => {
  const a = (await offlineDevice(browser, 'Ann')).page;
  const b = (await offlineDevice(browser, 'Ben')).page;
  await pairByText(a, b);
  await b.getByTestId('go-mine').click();
  const before = await words(b, 'my-words');
  await b.getByTestId('back').click();
  for (const p of [a, b]) {
    await p.getByTestId('go-details').click();
    await p.getByTestId('go-refresh').click();
  }
  expect(await words(a, 'refresh-words')).toEqual(await words(b, 'refresh-words'));
  await a.getByTestId('refresh-match').click();
  await b.getByTestId('refresh-match').click();
  await a.getByTestId('go-check').click();
  await b.getByTestId('go-mine').click();
  const after = await words(b, 'my-words');
  expect(after).not.toEqual(before);
  expect(after).toEqual(await words(a, 'expected-words'));
});

test('a damaged or out-of-order pairing code is refused with a plain message', async ({ browser }) => {
  const a = (await offlineDevice(browser, 'Ann')).page;
  await a.getByTestId('pair-new').click();
  await a.getByTestId('pair-join').click();
  await a.getByTestId('m1-use-text').click();
  await a.getByTestId('m1-paste').fill('hello there');
  await a.getByTestId('m1-submit').click();
  await expect(a.getByTestId('m1-error')).toHaveText(/not a P2PMFA pairing code/);
});
